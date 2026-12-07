# Runbook: the front page's floor totals (December 2026)

The signed-out front page (`src/components/classic/front/SignedOutFront.tsx`, board *SignedOutFront*, direction 1) shows every member's totals: members, games still in the wrap, and what they're worth at today's prices. A signed-out visitor can't read `user_metrics`, so this adds one read-only function that returns the three totals and nothing else (no names, no ids).

The totals come from `user_metrics`, which the numbers functions keep up to date with the counting rules (no hidden or removed games, no extras, no software). Until step 1 runs, the page simply leaves the panel out.

Run each block in the Supabase SQL Editor, one at a time.

## 1. Add the function

```sql
-- Every member's totals for the signed-out front page: counts only, no names or ids.
-- Reads user_metrics, which the numbers functions keep up to date with the counting rules
-- (no hidden or removed games, no extras, no software; money at today's prices).
create or replace function public.get_floor_totals()
returns table (members bigint, sealed bigint, value_cents bigint)
language sql
stable
security definer
set search_path = pg_temp, public
as $$
  select
    count(*) filter (where coalesce(m.total_games, 0) > 0)::bigint as members,
    coalesce(sum(m.unplayed_games), 0)::bigint as sealed,
    coalesce(sum(m.unplayed_value_cents), 0)::bigint as value_cents
  from public.user_metrics m
$$;

revoke all on function public.get_floor_totals() from public;
grant execute on function public.get_floor_totals() to anon, authenticated;
```

Expect "Success. No rows returned".

## 2. Check (read-only)

```sql
select * from public.get_floor_totals();
```

One row: `members` (players with at least one game), `sealed`, `value_cents` (divide by 100 for dollars).

## 3. Merge and publish

No edge functions.

## Undo

```sql
drop function if exists public.get_floor_totals();
```

The page leaves the panel out when the function is missing.
