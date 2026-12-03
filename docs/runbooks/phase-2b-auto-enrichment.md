# Phase 2b runbook: fill in game details automatically

**Why:** when someone imports their Steam library, new games get a basic row (name, icon) and go into the enrichment queue. Genres, prices and header images only get filled in when someone runs the admin Queue Manager by hand. This adds a scheduled job that does it every 5 minutes.

**Also in this phase:** the service-role key moves into Supabase Vault (encrypted storage inside your database). Today the nightly leaderboard job has the key pasted into its command in plain text. Both jobs will read it from Vault, so no scheduled job holds a copy of the key, and rotating it later means changing it in one place.

**Run this after Phase 2 is finished.** Phase 2 makes `fetch-steam-app-details` accept only admins and the service role, which is what these jobs use.

**Your time:** about 15 minutes, plus a check-back 10 minutes later. No code changes, nothing to merge or publish.

**What it costs:** nothing. Every 5 minutes is about 8,600 function calls a month against the free plan's 500,000, and the job skips the call entirely when the queue is empty. 25 games per run is well under Steam's rate limit.

Run every SQL block in the Supabase **SQL Editor**, one at a time.

---

## 1. Pre-checks (read-only)

```sql
select count(*) as secrets_in_vault from vault.secrets;
```

Any number (including 0) means Vault is ready. An error saying `vault` doesn't exist: send it to me before continuing.

```sql
select name from vault.secrets where name = 'unplayed_service_role_key';
```

Expected: no rows. If it returns a row, the secret already exists: skip step 2.

```sql
select status, count(*) from public.steam_app_queue group by status order by status;
```

Note these numbers; step 5 compares against them.

## 2. Move the key into Vault

This copies the key straight out of the existing leaderboard job, so you never have to paste it.

```sql
select vault.create_secret(
  (regexp_match(
    (select command from cron.job where jobname = 'daily-leaderboard-calculation'),
    'Bearer ([A-Za-z0-9._-]+)'
  ))[1],
  'unplayed_service_role_key',
  'Service-role key used by scheduled jobs (leaderboard, game enrichment)'
);
```

Expected: one row with a long id. If it errors with a "null value" message, the job's command didn't contain the key in the expected form; send me the error.

**Confirm Vault holds the same key the job uses:**

```sql
select
  (select decrypted_secret from vault.decrypted_secrets where name = 'unplayed_service_role_key')
  = (regexp_match(command, 'Bearer ([A-Za-z0-9._-]+)'))[1] as vault_matches_job
from cron.job
where jobname = 'daily-leaderboard-calculation';
```

Expected: `true`. If it's `false` or empty, stop and send me the result.

## 3. Point the leaderboard job at Vault

Scheduling a job under an existing name replaces it, so this swaps the old command for one that reads the key from Vault. The schedule (midnight UTC, 4 PM Pacific) stays the same.

```sql
select cron.schedule(
  'daily-leaderboard-calculation',
  '0 0 * * *',
  $job$
  select net.http_post(
    url := 'https://gwmygthanyycveyqqspr.supabase.co/functions/v1/calculate-leaderboard-rankings',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'unplayed_service_role_key')
    ),
    body := '{"scheduled": true}'::jsonb,
    timeout_milliseconds := 60000
  ) as request_id;
  $job$
);
```

**Run it once now to prove it works:**

```sql
do $$
declare c text;
begin
  select command into c from cron.job where jobname = 'daily-leaderboard-calculation';
  execute c;
end $$;
```

Wait a minute, then:

```sql
select created, status_code, left(content::text, 120) as response
from net._http_response
order by created desc
limit 3;
```

Expected: the newest row has `status_code` 200. A 409 means a calculation was already running; wait 10 minutes and run the block again. A 401 or 403: send me the row.

**Confirm no job holds a plain-text key anymore:**

```sql
select jobname from cron.job where command ~ 'eyJ[A-Za-z0-9_-]{20,}';
```

Expected: no rows.

## 4. Add the enrichment job

Every 5 minutes it does two things:

1. Puts back any game stuck in `processing` for over an hour, since a function that dies mid-batch leaves items stranded there today.
2. If anything is waiting, asks `fetch-steam-app-details` to process the next 25, highest priority first. This is exactly what the Queue Manager button does. The function replies immediately and works in the background, so runs can't pile up.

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
  where exists (select 1 from public.steam_app_queue where status = 'pending');
  $job$
);
```

Expected: one row with the new job's id.

## 5. Check back in about 10 minutes

**The job is running:**

```sql
select d.start_time, d.status, left(d.return_message, 80) as message
from cron.job_run_details d
join cron.job j using (jobid)
where j.jobname = 'enrich-queued-games'
order by d.start_time desc
limit 3;
```

Expected: `succeeded` on each run.

**The function accepted the call:**

```sql
select created, status_code, left(content::text, 120) as response
from net._http_response
order by created desc
limit 3;
```

Expected: `status_code` 202 ("processing started") or 200 ("No pending items in queue"). A 401 or 403 means the key didn't pass Phase 2's admin check; send me the row.

**The queue is moving:**

```sql
select status, count(*) from public.steam_app_queue group by status order by status;
```

Compared with step 1, `pending` should be lower and `completed` higher.

## Tuning

- **Faster:** raise the batch size, for example to 40 (stay at 50 or below for Steam's rate limit). Re-run step 4 with `"batchSize": 40`; it replaces the job.
- **Pause:** `select cron.unschedule('enrich-queued-games');` The Queue Manager button keeps working either way.

## Undo

```sql
select cron.unschedule('enrich-queued-games');
```

The leaderboard job keeps reading from Vault; that's the safer version and doesn't need undoing. When the key is rotated later, it's one update in Vault instead of editing jobs:

```sql
select vault.update_secret(
  (select id from vault.secrets where name = 'unplayed_service_role_key'),
  '<new service-role key>'
);
```
