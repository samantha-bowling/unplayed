# Runbook: one reliable US price per game

**Why:** prices came from three places that disagreed:

| Source | Problem |
| --- | --- |
| `games.price_cents` | Saved once when a game was first enriched. Older games were fetched without a country, so some prices may not be in US dollars. Never refreshed. |
| `game_prices` | Filled only for games that appeared in someone's bargain bin. Games with no price on Steam were saved as $0, which looks the same as free. |
| The sales feed | Its own Steam call, with the same $0 problem. |

Library value, dust and the store each read a different mix, so a game could be free in one place and $59.99 in another.

**After this:**

- **One lookup sets every game's price.** It's the same Steam call as the box art and tags (`GetItems`, US prices), and it now also records:
  - **list price**, which feeds library value and dust;
  - **today's price** and **discount**, which feed the bargain bin.
- **"Free" and "not sold anymore" are different.**
  - Free games are $0.
  - Unlisted or delisted games have an **unknown** price. They're left out of library value and score the middle price tier for dust.
- **Both stores are written together:** `game_prices` and `games.price_cents` always agree, in US dollars.
- **Prices are re-checked every 30 days,** along with box art and tags. The existing 5-minute job does it, a few hundred games at a time. There's no new scheduled job.
- **The bargain bin uses the same lookup,** so a price it fetches is saved for everything else too.
- **Dust follows prices automatically.** When a price changes, everyone's dust for that game is rescored (the database trigger from batch C).

**Your time:** about 15 minutes, plus two check-backs of about 25 minutes each.

Run every SQL block in the Supabase **SQL Editor**, one at a time.

---

## 1. Before (read-only)

How far apart the two price stores are today:

```sql
select
  count(*) as games,
  count(*) filter (where gp.app_id is null) as no_price_record,
  count(*) filter (where gp.initial_price_cents is not null and g.price_cents is distinct from gp.initial_price_cents) as stores_disagree,
  count(*) filter (where gp.initial_price_cents = 0 and coalesce(g.price_cents, 1) <> 0) as zero_but_not_free
from public.games g
left join public.game_prices gp on gp.app_id = g.id;
```

Note the numbers. Step 6 compares against them.

## 2. Ship the code

1. Merge the pull request.
2. In Lovable, deploy **`fetch-steam-app-details`** and **`get-sales`**.

There are no app changes, so nothing to publish.

## 3. Re-check store data every 30 days

This replaces the 5-minute job's condition. It now also runs when any game's store data is more than 30 days old.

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
     or exists (select 1 from public.games
                where library_capsule_checked_at is null
                   or library_capsule_checked_at < now() - interval '30 days');
  $job$
);
```

Expected: one row with the job's id.

## 4. Refresh every game's price now (temporary job, ~25 minutes)

Queue every game:

```sql
with d as (
  update public.games set library_capsule_checked_at = null
  returning 1
)
select count(*) as queued from d;
```

Expected: about the size of the catalog. If Supabase shows the RLS prompt, choose the option that runs the query as written.

Then start the backfill:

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

After a couple of minutes, check the first runs:

```sql
select created, status_code, left(content::text, 200) as response
from net._http_response
order by created desc
limit 3;
```

Expected: `200` with `{"checked":1000,"found":…,"withTags":…,"priced":…,"failedSaves":0,…}`. `priced` counts free and paid games; the rest are unlisted or unknown. A `failedSaves` above 0: send me the row.

Progress:

```sql
select count(*) filter (where library_capsule_checked_at is null) as left_to_check
from public.games;
```

When it's **0**:

```sql
select cron.unschedule('backfill-library-capsules');
```

## 5. Recalculate everyone's numbers (temporary job, ~25 minutes)

The new prices change library values and dust. Dust per game was already rescored by the trigger as prices came in; this recalculates every user's saved totals and per-game dust, 40 users a minute:

```sql
create table if not exists public.numbers_catch_up_done (user_id uuid primary key);
alter table public.numbers_catch_up_done enable row level security;

create or replace function public.numbers_catch_up()
returns text
language plpgsql
security definer
set search_path = pg_temp, public
set statement_timeout = '170s'
as $$
declare
  u uuid;
  n integer := 0;
begin
  for u in
    select x.user_id from (select distinct user_id from public.user_games) x
    where not exists (select 1 from public.numbers_catch_up_done d where d.user_id = x.user_id)
    limit 40
  loop
    perform public.calculate_user_metrics_with_clean_score_internal(u);
    perform public.refresh_user_dust_breakdowns_internal(u);
    insert into public.numbers_catch_up_done (user_id) values (u) on conflict do nothing;
    n := n + 1;
  end loop;
  return case when n > 0 then format('recalculated %s users', n) else 'done' end;
end;
$$;
revoke execute on function public.numbers_catch_up() from public, anon, authenticated;

select cron.schedule('numbers-catch-up', '* * * * *', $job$ select public.numbers_catch_up(); $job$);
```

Progress:

```sql
select (select count(*) from public.numbers_catch_up_done) as users_recalculated,
       (select count(distinct user_id) from public.user_games) as users_total;
```

When they match, clean up:

```sql
select cron.unschedule('numbers-catch-up');
drop function if exists public.numbers_catch_up();
drop table if exists public.numbers_catch_up_done;
```

## 6. Check

Run step 1 again. Expected:
- `no_price_record` near 0;
- `stores_disagree` 0;
- `zero_but_not_free` 0.

Your numbers:

```sql
select total_games, unplayed_games, total_dust_score,
       total_library_value_cents / 100.0 as library_value_dollars
from public.user_metrics
where user_id = '6acbbe42-a14d-42f1-9866-b29fc8041b22';
```

And your 10 priciest games, as a sanity check. They should look like real US prices:

```sql
select g.name, g.price_cents / 100.0 as list_price, gp.final_price_cents / 100.0 as today, gp.discount_percent
from public.user_games ug
join public.games g on g.id = ug.game_id
left join public.game_prices gp on gp.app_id = g.id
where ug.user_id = '6acbbe42-a14d-42f1-9866-b29fc8041b22'
  and coalesce(ug.hidden, false) = false and ug.removed_at is null
order by g.price_cents desc nulls last
limit 10;
```

---

## Follow-up (same day): use the game's own package, not a bundle

The first run priced a few games from multi-game bundles. Steam's "best purchase option" can be a cheaper bundle: House Flipper came out at $38.23 list for a 2-game bundle instead of $24.99. The lookup now takes the game's own package, the first non-bundle option, which is how Steam lists the base game. Bundles are never used.

To apply it:
1. Merge the pull request, then deploy `fetch-steam-app-details` and `get-sales`.
2. Re-run **step 4** (queue every game, then the backfill job; about 25 minutes).
3. Re-run **step 5** (recalculate everyone; about 12 minutes), including its cleanup.
4. Run the step 6 checks.

## Undo

Revert the pull request and deploy both functions. The refreshed prices are correct data and can stay. To restore the old job condition, re-run the step 2b block from `data-b-leaderboard-ranks.md`.
