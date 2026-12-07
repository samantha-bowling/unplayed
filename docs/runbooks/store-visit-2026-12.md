# Runbook: the account remembers the first store visit (`users.store_visited_at`), 2026-12

> **Completed 2026-12-07.** Steps 1-2 ran in the Supabase SQL Editor; both results matched.

Board `V2FirstVisit`: four nudges on the classic pages (temporary card, Today's store panel, the phone's
line, SAM's ticker line) for members whose library is imported and who have never walked into the store.
The store only kept a note per browser (`unplayed:card-printed:<uid>` in localStorage), so a visit on a
laptop couldn't clear the nudges on a phone. The account now remembers it.

## Step 1 (read only)

```sql
select
  (select json_agg(column_name || ' ' || data_type order by ordinal_position)
     from information_schema.columns
    where table_schema = 'public' and table_name = 'users'
      and (column_name ilike '%store%' or column_name ilike '%visit%' or column_name ilike '%card%')) as related_columns,
  (select json_agg(column_name order by column_name)
     from information_schema.column_privileges
    where table_schema = 'public' and table_name = 'users' and grantee = 'authenticated' and privilege_type = 'UPDATE') as members_can_update,
  (select count(*) from public.users) as members;
```

Result 2026-12-07: `related_columns` = `public_card jsonb` only; members can update 17 profile columns
one by one (per-column grants); 543 members.

## Step 2: the column

```sql
alter table public.users add column if not exists store_visited_at timestamptz;
grant update (store_visited_at) on public.users to authenticated;
```

Result 2026-12-07: `timestamp with time zone`; members can set it, visitors can't; 0 marked.

Members can only update their own row (row-level security, as for `public_card`). Setting it early or
clearing it only changes which nudges you see yourself.

## How the site uses it

- The store sets it (`markStoreVisit`, `src/hooks/use-store-visit.ts`) when SAM prints your card, and when
  you walk in with your card already printed in that browser.
- The classic pages set it for visits made before this existed: a browser with the store's
  `card-printed` note marks the account the next time you open any classic page.
- The nudges show when `store_visited_at` is null, the library is imported, the store is on, and this
  browser has no card-printed note (`src/lib/store-visit.ts`). Undefined (profile still loading) shows none.
- Members who visited only on a browser they don't use any more see the nudges until their next walk-in.
