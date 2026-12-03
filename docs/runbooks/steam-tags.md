# Runbook: Steam user tags per game

**Why:** the store's aisles come from `games.genres`, which holds only Steam's broad genres (Action, Indie…). Vibe aisles like Horror, Roguelike or Cozy need Steam's **user tags**. They come from the same Steam call as the box art (`GetItems`), so this adds them to that lookup.

**After this:**

- `games.tags` holds up to 20 tag names, highest weight first, for example `{Card Game, Roguelike, Roguelike Deckbuilder, …}`. It's null when Steam has none.
- New games get tags along with their box art: during enrichment, and in the 5-minute job's top-up.
- `games.library_capsule_checked_at` now means "box art and tags last fetched from Steam".
- `useUserGames()` returns `tags` with each game.

**Order matters:** add the column (step 1) **before** publishing. The published app asks for `tags`, and the database refuses a request for a column that doesn't exist yet.

**Your time:** about 10 minutes plus a check-back after ~25 minutes. Same pattern as the box-art backfill.

Run every SQL block in the Supabase **SQL Editor**, one at a time.

---

## 1. Add the column (safe any time)

```sql
alter table public.games add column if not exists tags text[];
```

Expected: "Success. No rows returned".

## 2. Ship the code

1. Merge the pull request.
2. In Lovable, deploy `fetch-steam-app-details`.
3. Publish (Publish → Update).

## 3. Queue every game for a re-check

This clears the "last checked" time on games that don't have tags yet, so the backfill picks them up again. It fetches box art and tags together, and box art is simply refreshed.

```sql
with d as (
  update public.games
     set library_capsule_checked_at = null
   where tags is null
  returning 1
)
select count(*) as queued from d;
```

Expected: roughly the size of the catalog (about 24,000).

## 4. Try one batch by hand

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

Expected: the newest row has `status_code` 200 and a response like `{"checked":1000,"found":…,"withTags":…,"failedSaves":0,"remaining":…}`. `withTags` is usually most of `checked`.

- A `failedSaves` above 0, or an error mentioning `tags`: send me the row.
- `stoppedBecause` saying "tag list…": Steam's tag list didn't load. Wait a few minutes and run it again.

## 5. Let it run (temporary job)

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

**Progress:**

```sql
select count(*) filter (where library_capsule_checked_at is null) as left_to_check,
       count(*) filter (where tags is not null) as with_tags,
       count(*) as total_games
from public.games;
```

## 6. When `left_to_check` is 0: remove the job

```sql
select cron.unschedule('backfill-library-capsules');
```

The regular enrichment job keeps new games covered from here.

---

## Undo

Unschedule the job, revert the pull request, deploy `fetch-steam-app-details`, publish, then:

```sql
alter table public.games drop column if exists tags;
```
