# Runbook: the Steam account's age (`users.steam_created_at`), 2026-12

The party room's birthday cake has one candle for each year of the player's Steam account (Sam, 2026-12-23).
Steam already sends the date (`timecreated`) with the name and avatar we fetch; this saves it.

**Order:** step 1, merge, step 2, publish, step 3. In any other order nothing breaks: the functions save the date on
its own and carry on if the column is missing, and the cake shows nine plain candles until it knows.

## Step 1: the column

```sql
alter table public.users add column if not exists steam_created_at timestamptz;

select
  (select data_type from information_schema.columns
    where table_schema = 'public' and table_name = 'users' and column_name = 'steam_created_at') as type,
  has_column_privilege('authenticated', 'public.users', 'steam_created_at', 'SELECT') as members_can_read,
  has_column_privilege('authenticated', 'public.users', 'steam_created_at', 'UPDATE') as members_can_change;
```

Expected: `timestamp with time zone | true | false`. Members read only their own row (row-level security), and only
the functions write it. It isn't in `v_public_profiles`, so visitors never see it.

If `members_can_read` is **false**, run `grant select (steam_created_at) on public.users to authenticated;` right
away: the site reads the whole row, and one unreadable column makes that fail.

## Step 2: deploy

In Lovable, deploy `steam-auth` and `import-library`. New links save the date at once; everyone else's is filled in
at their next sync (about once a day when they visit, or SYNC).

## Step 3 (read only, after a sync)

```sql
select count(*) filter (where steam_created_at is not null) as known,
       min(steam_created_at)::date as oldest,
       count(*) as members
from public.users;
```

Expected: `known` at least 1, `oldest` no earlier than 2003-09-12 (when Steam opened).

## Undo

```sql
alter table public.users drop column if exists steam_created_at;
```
