# Runbook: drop TRUNCATE / TRIGGER / REFERENCES from visitors and members, 2026-12

> **Completed 2026-12-07.** Both steps ran in the Supabase SQL Editor.

Supabase grants `anon` and `authenticated` every table privilege by default. The site only needs
SELECT / INSERT / UPDATE / DELETE (and row-level security decides which rows). TRUNCATE, TRIGGER and
REFERENCES are never used; the API can't reach them, but nobody needs them. `game_picks` lost them in
`pick-history-2026-12.md`; this does the rest of `public`.

## Step 1 (read only)

```sql
select
  count(distinct table_name) as objects,
  count(*) filter (where privilege_type = 'TRUNCATE') as truncate_grants,
  count(*) filter (where privilege_type = 'TRIGGER') as trigger_grants,
  count(*) filter (where privilege_type = 'REFERENCES') as references_grants,
  json_agg(distinct table_name order by table_name) as tables
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
  and privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES');
```

Result 2026-12-07: 25 tables and views, 50 of each (both roles on every one).

## Step 2

```sql
do $$
declare r record;
begin
  for r in
    select c.relname
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
  loop
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated', r.relname);
  end loop;
end $$;

alter default privileges for role postgres in schema public revoke truncate, trigger, references on tables from anon, authenticated;
```

Result 2026-12-07: `left_over` 0, `everyday_grants_kept` 74 (SELECT / INSERT / UPDATE / DELETE untouched).
New tables created by `postgres` (the SQL Editor's role) no longer get the three either.
