# Runbook: portrait box art (library capsules)

**Why:** the store's shelves show each game's portrait cover. Today the app guesses the URL (`…/steam/apps/{appid}/library_600x900.jpg`), which 404s for newer games whose art lives at hashed paths. Steam's public `GetItems` endpoint returns the real path, many games per call, with no API key.

**After this:**

- `games.library_capsule` holds the full URL of each game's portrait art, or null when Steam has none. `games.library_capsule_checked_at` records when it was checked.
- The enrichment job fills both for every game it enriches (one extra Steam call per batch).
- A one-off backfill fills the existing ~24k games: 1,000 games a minute for about 25 minutes. It uses a temporary scheduled job that you remove at the end.
- `useUserGames()` returns `library_capsule` with each game.

**Order matters:** add the columns (step 1) **before** publishing. The published app asks for `library_capsule`, and the database refuses a request for a column that doesn't exist yet.

**Your time:** about 10 minutes plus a check-back after ~25 minutes. Cost: nothing. About 250 Steam calls in total, one a second at most, and the temporary job idles once it's done.

Run every SQL block in the Supabase **SQL Editor**, one at a time.

---

## 1. Add the columns (safe any time)

```sql
alter table public.games
  add column if not exists library_capsule text,
  add column if not exists library_capsule_checked_at timestamptz;

create index if not exists games_capsule_unchecked_idx
  on public.games (id) where library_capsule_checked_at is null;
```

Expected: "Success. No rows returned". The small index lets the backfill find unchecked games quickly, and it shrinks to nothing as they're checked.

## 2. Ship the code

1. Merge the pull request.
2. In Lovable, deploy `fetch-steam-app-details`.
3. Publish (Publish → Update).

## 3. Try one batch by hand

```sql
select net.http_post(
  url := 'https://gwmygthanyycveyqqspr.supabase.co/functions/v1/fetch-steam-app-details',
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'unplayed_service_role_key')
  ),
  body := '{"backfillCapsules": true, "limit": 1000}'::jsonb,
  timeout_milliseconds := 60000
) as request_id;
```

Wait about a minute, then:

```sql
select created, status_code, left(content::text, 200) as response
from net._http_response
order by created desc
limit 3;
```

Expected: the newest row has `status_code` 200 and a response like `{"checked":1000,"found":…,"failedSaves":0,"remaining":…,"stoppedBecause":null}`.

- `found` is usually most of `checked`. Old or delisted games often have no capsule, and that's fine.
- `stoppedBecause: "rate limited"`: Steam asked us to slow down. Wait 5 minutes and run it again.
- A 401 or 403, `failedSaves` above 0, or an error mentioning `library_capsule`: send me the row.

## 4. Let it run (temporary job)

```sql
select cron.schedule(
  'backfill-library-capsules',
  '* * * * *',
  $job$
  select net.http_post(
    url := 'https://gwmygthanyycveyqqspr.supabase.co/functions/v1/fetch-steam-app-details',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'unplayed_service_role_key')
    ),
    body := '{"backfillCapsules": true, "limit": 1000}'::jsonb,
    timeout_milliseconds := 60000
  )
  where exists (select 1 from public.games where library_capsule_checked_at is null);
  $job$
);
```

Expected: one row with the job's id. It runs every minute and does nothing once every game has been checked.

**Progress** (run any time):

```sql
select count(*) filter (where library_capsule_checked_at is null) as left_to_check,
       count(*) filter (where library_capsule is not null) as with_capsule,
       count(*) as total_games
from public.games;
```

`left_to_check` should drop by about 1,000 a minute.

## 5. When `left_to_check` is 0: remove the job

```sql
select cron.unschedule('backfill-library-capsules');
```

Expected: `true`. From here on, the regular enrichment job fills new games as they're imported.

---

## Undo

The columns are harmless to keep. To remove everything: unschedule the job (step 5), revert the pull request, deploy `fetch-steam-app-details`, publish, then:

```sql
drop index if exists public.games_capsule_unchecked_idx;
alter table public.games drop column if exists library_capsule, drop column if exists library_capsule_checked_at;
```
