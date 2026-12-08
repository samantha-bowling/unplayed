# Runbook: Steam ratings in the database (2026-12)

Adds Steam's all-time user rating (the word on the store page, percent positive, review
count) to every game. It comes with the store-data lookup the enrichment job already
makes (`IStoreBrowseService/GetItems` with `include_reviews`), 100 games per call, so it
adds no Steam calls; the job fills the whole catalog in about 10 hours (200 games every
5 minutes) and then refreshes ratings with the monthly re-check.

Code: `supabase/functions/shared/steam-reviews.ts` (reads the summary),
`shared/steam-capsules.ts` (asks for it and saves it), `fetch-steam-app-details`
(the top-up also picks games whose reviews were never fetched). Tests:
`src/lib/steam-reviews.test.ts`.

Order matters: the columns (step 3) must exist **before** the functions are deployed
(step 4), or the job's saves fail and box art, tags and prices stop updating too.

Run each block on its own in the Supabase SQL Editor (it shows only the last result).

## 1. Size the catalog (read-only) — ran 2026-12-07

24,334 games (24,259 owned by someone); all checked in the last 30 days (198 in the
last day, so the job is idle); 4,223 owned games have Metacritic; 9,625 are owned by 5+
members, 6,106 of them without Metacritic.

## 2. Show the enrichment job (read-only) — ran 2026-12-07: matched exactly

```sql
select schedule, active, command from cron.job where jobname = 'enrich-queued-games';
```

Expected: `*/5 * * * *`, active, the command from `review-fixes-2026-12.md` (resets
stuck and failed queue rows, then calls `fetch-steam-app-details` with
`{"processBatch": true, "batchSize": 25}` when the queue has work or box art is due).

## 3. Add the columns — ran 2026-12-07: 4 columns, read true/true, write false/false, 24,334 to fill

```sql
alter table public.games
  add column if not exists steam_review_score smallint,
  add column if not exists steam_review_percent smallint,
  add column if not exists steam_review_count integer,
  add column if not exists steam_reviews_checked_at timestamptz;

alter table public.games drop constraint if exists games_steam_review_score_check;
alter table public.games add constraint games_steam_review_score_check
  check (steam_review_score between 0 and 9);
alter table public.games drop constraint if exists games_steam_review_percent_check;
alter table public.games add constraint games_steam_review_percent_check
  check (steam_review_percent between 0 and 100);
alter table public.games drop constraint if exists games_steam_review_count_check;
alter table public.games add constraint games_steam_review_count_check
  check (steam_review_count >= 0);

comment on column public.games.steam_review_score is
  'Steam all-time user review score, 0-9 (9 Overwhelmingly Positive ... 1 Overwhelmingly Negative; 0 = under 10 reviews). Null = no summary from Steam.';
comment on column public.games.steam_review_percent is 'Steam all-time percent of positive reviews, 0-100.';
comment on column public.games.steam_review_count is 'Steam all-time review count.';
comment on column public.games.steam_reviews_checked_at is
  'When the review summary was last fetched (also set for apps Steam does not know).';

-- The enrichment job asks for games whose reviews were never fetched; this keeps that cheap.
create index if not exists games_steam_reviews_unchecked_idx
  on public.games (id) where steam_reviews_checked_at is null;

select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'games'
      and column_name in ('steam_review_score', 'steam_review_percent', 'steam_review_count', 'steam_reviews_checked_at')) as new_columns,
  has_column_privilege('anon', 'public.games', 'steam_review_score', 'select') as anon_can_read,
  has_column_privilege('authenticated', 'public.games', 'steam_review_score', 'select') as members_can_read,
  has_column_privilege('anon', 'public.games', 'steam_review_score', 'update') as anon_can_write,
  has_column_privilege('authenticated', 'public.games', 'steam_review_score', 'update') as members_can_write,
  (select count(*) from public.games where steam_reviews_checked_at is null) as to_fill;
```

Expected: `new_columns` 4, can read true / true, can write false / false, `to_fill`
24,334 (or so). Safe to run again.

## 4. Merge and deploy

Merge the PR, then in Lovable deploy **`fetch-steam-app-details`** and **`get-sales`**
(both use the shared store-data lookup). Nothing changes yet: every game is fresh, so
the job doesn't run until step 5 tells it about the ratings to fill.

## 5. Let the job fill the ratings

Same job as before, with one more reason to run: games whose reviews were never fetched.

```sql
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
                   or library_capsule_checked_at < now() - interval '30 days')
     or exists (select 1 from public.games where steam_reviews_checked_at is null);
  $job$
);

select jobname, schedule, active from cron.job where jobname = 'enrich-queued-games';
```

Expected: one row, `*/5 * * * *`, active.

## 6. Watch it fill (read-only, any time)

```sql
select
  count(*) filter (where steam_reviews_checked_at is not null) as checked,
  count(*) filter (where steam_reviews_checked_at is null) as to_go,
  count(*) filter (where steam_review_score between 1 and 9) as rated,
  count(*) filter (where steam_review_score = 0) as under_10_reviews,
  count(*) filter (where steam_reviews_checked_at is not null and steam_review_score is null) as no_summary,
  max(steam_reviews_checked_at) as last_checked
from public.games;
```

Expected after the first 10 minutes: `checked` around 400 and climbing ~200 per run;
`to_go` reaches 0 in about 10 hours. `no_summary` = apps Steam no longer lists.

## 7. Spot-check (read-only)

```sql
select id, name, steam_review_score, steam_review_percent, steam_review_count
from public.games
where id in (620, 20, 360, 1145360, 211820, 1086940)
order by id;
```

Expected (as of 2026-12-07; counts grow): Team Fortress Classic 8 / 86%, HL Deathmatch:
Source 6 / 74%, Portal 2 9 / 98%, Starbound 8 / 90%, Hades 9 / 97%, Baldur's Gate 3
9 / 96%.

## Undo

Put the job back with the step 5 block minus the last `or exists (...)` line. The
columns can stay (nothing reads them yet); to remove them:

```sql
drop index if exists public.games_steam_reviews_unchecked_idx;
alter table public.games
  drop column if exists steam_review_score,
  drop column if exists steam_review_percent,
  drop column if exists steam_review_count,
  drop column if exists steam_reviews_checked_at;
```

Only after deploying the previous version of the two functions (they write the columns).
