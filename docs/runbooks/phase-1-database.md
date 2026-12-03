# Phase 1 runbook: get the database back under the free-plan limit

> **Completed 2026-12-02.** 768 MB → 125 MB. 184 queue entries and 190,868 unowned games deleted; 24,122 owned games kept; 22,605 descriptions shortened. What differed from the steps below:
> - The SQL Editor shows "No rows returned" for deletes and updates, not a row count. Wrap them as `with d as (delete ... returning 1) select count(*) from d;` to see the count.
> - Step 5b timed out in the editor (cancelled, nothing deleted). Foreign-key checks were scanning tables without an index on `game_id`. Fix: indexes were added on every column that references `games(id)` (`user_games`, `game_dust_breakdowns`, `game_estimates`, `game_picks`, `user_shelf_life`), then the delete ran as a temporary `pg_cron` job (`purge-orphan-games`) removing 20,000 rows a minute, unscheduled when it finished.
> - `VACUUM FULL` can't run inside a transaction, so each line had to be run on its own, without the `set session characteristics` line.
> - `users.steam_id` is unique (`users_steam_id_key`).

**Why:** the database is 0.82 GB against the free plan's 0.5 GB, so Supabase restricts the project and saves, imports and metric refreshes fail. About 0.5 GB of that is a cache of the Steam store catalog: full store-page HTML descriptions, screenshot lists nobody displays, and tens of thousands of games no Unplayed user owns.

**What this touches:** only the Steam catalog cache (`games`, `steam_app_queue`). It never deletes rows from `users`, `user_games` or any other user table. Everything it removes can be fetched again from Steam: a game a user imports later gets its row recreated by `import-library`.

**Your time:** about an hour, most of it waiting on the last step.

Run these in order. Every SQL block below goes into the Supabase **SQL Editor** on its own (paste one block, Run, read the result, then the next). Each block starts with a line that lifts the read-only restriction for that run, because the editor can open a fresh connection each time.

---

## 1. Optional backup

The steps below only remove re-fetchable cache data, so the dry-run counts in step 4 are the main safety net. If you have Docker Desktop installed, a full backup is two commands (connection string: dashboard, **Connect**, **Session pooler**):

```
npx supabase db dump --db-url "<connection string>" -f unplayed-schema.sql
npx supabase db dump --db-url "<connection string>" --data-only -f unplayed-data.sql
```

Keep both files outside the repo. The schema file is also what a later phase commits as the database baseline.

## 2. Merge the pull request, then confirm the function deployed

The PR changes `fetch-steam-app-details` so it stops storing full descriptions and screenshots. If it isn't deployed before step 5, the next enrichment run puts them back.

- Dashboard, **Edge Functions**, `fetch-steam-app-details`: the last-deployed time should be after the merge.
- If it isn't, deploy it: in Lovable, ask it to "deploy the fetch-steam-app-details edge function", or from a terminal: `npx supabase functions deploy fetch-steam-app-details --project-ref gwmygthanyycveyqqspr`
- Same page: delete `fetch-steam-app-list`. The PR removes its code, but deleting a folder in git does not undeploy a function.

## 3. Check for scheduled jobs

```sql
set session characteristics as transaction read write;
select jobid, jobname, schedule, command from cron.job;
```

- If any `command` mentions `fetch-steam-app-list`, remove it: `select cron.unschedule(<jobid>);` (with the read-write line above it).
- An error saying `cron.job` does not exist means there are no scheduled jobs. Carry on.
- Note anything that mentions `fetch-steam-app-details` or `prioritize-smart-queue`; Phase 2 puts those behind an admin check and the job will need to authenticate.

## 4. Dry run: see the numbers before anything changes

```sql
set session characteristics as transaction read write;
select
  (select count(*) from public.games) as games_total,
  (select count(*) from public.games g
    where not exists (select 1 from public.user_games x where x.game_id = g.id)
      and not exists (select 1 from public.game_dust_breakdowns x where x.game_id = g.id)
      and not exists (select 1 from public.game_estimates x where x.game_id = g.id)
      and not exists (select 1 from public.game_picks x where x.game_id = g.id)
      and not exists (select 1 from public.user_shelf_life x where x.game_id = g.id)
      and not exists (select 1 from public.game_prices x where x.app_id = g.id)) as games_nobody_owns,
  (select count(*) from public.steam_app_queue) as queue_total,
  (select count(*) from public.steam_app_queue q
    where not exists (select 1 from public.user_games ug where ug.game_id = q.app_id)) as queue_nobody_owns,
  pg_size_pretty(pg_database_size(current_database())) as db_size_before;
```

**Stop and check before going on:** `games_nobody_owns` should be clearly smaller than `games_total`. If the two are equal, something is wrong (it would mean no user owns any game); don't run step 5, and send the result back.

## 5. Remove the cache data

Run each block separately, in this order.

**5a. Clear queue entries for games no user owns**

```sql
set session characteristics as transaction read write;
delete from public.steam_app_queue q
where not exists (select 1 from public.user_games ug where ug.game_id = q.app_id);
```

The row count it reports should match `queue_nobody_owns` from step 4.

**5b. Delete catalog games nobody references**

```sql
set session characteristics as transaction read write;
delete from public.games g
where not exists (select 1 from public.user_games x where x.game_id = g.id)
  and not exists (select 1 from public.game_dust_breakdowns x where x.game_id = g.id)
  and not exists (select 1 from public.game_estimates x where x.game_id = g.id)
  and not exists (select 1 from public.game_picks x where x.game_id = g.id)
  and not exists (select 1 from public.user_shelf_life x where x.game_id = g.id)
  and not exists (select 1 from public.game_prices x where x.app_id = g.id);
```

Should match `games_nobody_owns`. If it errors with a foreign-key violation instead, nothing was deleted; send the error back.

**5c. Drop the screenshots column (not read anywhere in the app)**

```sql
set session characteristics as transaction read write;
alter table public.games drop column if exists screenshots;
```

**5d. Shrink the remaining descriptions to a short plain-text excerpt** (the app does not display them today)

```sql
set session characteristics as transaction read write;
update public.games
set description = left(regexp_replace(description, '<[^>]+>', ' ', 'g'), 400)
where description is not null and length(description) > 400;
```

## 6. Reclaim the space

Deleting rows and dropping a column don't shrink the database until the tables are rewritten. Run **each line on its own**, smallest first. Each one locks its table while it runs (seconds to a few minutes); during that time the library page may show an error. Nothing is lost, it just has to finish.

```sql
vacuum full public.steam_app_queue;
```
```sql
vacuum full public.games;
```
```sql
vacuum full public.user_games;
```

If one of these says it can't run in a read-only transaction, run `set session characteristics as transaction read write;` on its own first, then the vacuum line on its own.

## 7. Confirm, and lift read-only mode

```sql
set session characteristics as transaction read write;
select pg_size_pretty(pg_database_size(current_database())) as db_size_after;
select indexname, indexdef from pg_indexes
where schemaname = 'public' and tablename = 'users';
set default_transaction_read_only = 'off';
```

- `db_size_after` should be well under 500 MB. The dashboard's usage figure is measured periodically, so it can lag behind by a few hours.
- Send back the `users` index list: Phase 3 needs to know whether `steam_id` is unique.

## 8. Click through the live site

1. Signed in: the library page loads, and refreshing or importing your Steam library works. This is the real test that saves work again.
2. The random picker on the home page picks a game.
3. Signed out: open a public profile (`/u/<your id>`) and it renders.

## Undo

- Code: revert the pull request.
- Data: only re-fetchable Steam cache data was removed. A game a user imports later is recreated by `import-library` and queued for details, which the admin Queue Manager fills in as before.
