# Anonymous deletion records, December 2026

Sam, 2026-12-23: after an account is deleted, keep only the date, the reason and the feedback. No name, user ID or
SteamID. `delete-account` stops saving them and clears the member's admin log rows (the `steam_link` row held the
SteamID). This page lets the table accept a record without an ID, then cleans up the old rows.

**Order:** steps 1 and 2, merge, have Lovable deploy `delete-account`, publish, then steps 3 and 4. If the function goes
out before step 2, deletions still work but may not be recorded.

Run the steps one at a time in the Supabase SQL editor.

## 1. Look first (read only)

```sql
select
  (select count(*) from public.account_deletions) as records,
  (select count(*) from public.account_deletions where username is not null or user_id is not null
     or coalesce(metadata, '{}'::jsonb) <> '{}'::jsonb) as records_with_identity,
  (select count(*) from public.admin_audit_logs a
     where (a.target_user_id is not null and not exists (select 1 from auth.users u where u.id = a.target_user_id))
        or (a.metadata->>'checked_user_id' is not null
            and not exists (select 1 from auth.users u where u.id::text = a.metadata->>'checked_user_id'))) as log_rows_of_deleted_members,
  (select count(*) from auth.audit_log_entries) as supabase_auth_log_rows;
```

Note the numbers. `supabase_auth_log_rows` is the sign-in log that Supabase writes into this database (8,462 rows on
2026-12-23). Step 5 deals with it.

## 2. Allow a record without an ID

```sql
alter table public.account_deletions alter column user_id drop not null;
```

Expect "Success. No rows returned". Safe to run twice, and the current site keeps working.

## 3. Clean up the old records (can't be undone)

Only after `delete-account` is deployed. Dates, reasons and feedback stay.

```sql
begin;
update public.account_deletions
   set username = null, user_id = null, metadata = '{}'::jsonb
 where username is not null or user_id is not null or coalesce(metadata, '{}'::jsonb) <> '{}'::jsonb;

delete from public.admin_audit_logs a
 where (a.target_user_id is not null and not exists (select 1 from auth.users u where u.id = a.target_user_id))
    or (a.metadata->>'checked_user_id' is not null
        and not exists (select 1 from auth.users u where u.id::text = a.metadata->>'checked_user_id'));
commit;
```

## 4. Check

Run step 1 again. Expect the same `records`, then `0` and `0`. Skim the feedback too, in case someone typed their own name.

## 5. Stop and clear the sign-in log (can't be undone)

Supabase writes a row here for every sign-in and token refresh, with the member's user ID, email and name. Deleting an
account doesn't remove those rows, and adds one more with the email. Nothing on the site reads them. Doesn't depend on the
other steps.

First, in the Supabase dashboard: Authentication, Audit Logs, turn off "Write audit logs to the database". Supabase still
keeps recent sign-in events in its own logs, which the Privacy Policy mentions. Then clear the table:

```sql
delete from auth.audit_log_entries;
```

Nobody is signed out: sessions live in other tables. A few minutes later, expect `0`:

```sql
select count(*) from auth.audit_log_entries;
```
