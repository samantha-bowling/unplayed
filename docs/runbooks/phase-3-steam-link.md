# Phase 3 runbook: a Steam link the server verifies

**Why:** today the browser tells the server which Steam account to link. After you sign in on Steam, the `steam-auth` function sends your Steam ID back to the app in the address bar, and the app passes it to `upsert-user`, which saves whatever it's given. Nothing checks that the Steam login really happened. A signed-in user can claim any Steam ID, either through `upsert-user` or by writing to the `users` table directly (the table's own policies allow it), and then import that person's library under their own account.

**After this phase:**

- `steam-auth` checks your session before sending you to Steam. Steam sends you back to unplayed.wtf (Steam only accepts a return address on the site it names, which is why the first version showed "Error" on Steam's page), and that page hands Steam's reply to `steam-auth`, which asks Steam to confirm it's genuine (`check_authentication`), checks it's the same signed-in account that started, and saves the link itself.
- `upsert-user` is gone.
- The database refuses any change to `steam_id`, `steam_name` or `steam_avatar` that comes from a signed-in user's own session. Only the server can set them.
- Sign-in stays Discord or Twitch. Linking Steam stays a separate step, same buttons as today.

**Your time:** about 20 minutes. Part A is SQL (safe to run before the merge, nothing visible changes). Part B is merge, deploy, publish. Part C is testing.

**Heads-up:** between deploying `steam-auth` (B2) and publishing (B3), the live site still has the old Link Steam button, and pressing it shows "This page was out of date". Do B2 and B3 back to back.

Run every SQL block in the Supabase **SQL Editor**, one at a time.

---

## Part A: database guard

### A1. Pre-check (read-only)

```sql
select
  (select count(*) from pg_indexes
    where schemaname = 'public' and tablename = 'users'
      and indexdef ilike 'create unique index%(steam_id)%') as unique_steam_id_indexes,
  (select count(*) from (select steam_id from public.users group by steam_id having count(*) > 1) d) as duplicate_steam_ids,
  (select count(*) from pg_policies
    where schemaname = 'public' and tablename = 'users'
      and policyname = 'Users can create own profile') as insert_policy_present,
  (select count(*) from pg_trigger
    where tgrelid = 'public.users'::regclass and not tgisinternal
      and tgname = 'guard_users_steam_columns') as guard_present;
```

Expected: `duplicate_steam_ids` = 0, `guard_present` = 0. Note the other two numbers:

- `unique_steam_id_indexes` = 0: run A2. If it's 1 or more, skip A2.
- `duplicate_steam_ids` above 0: stop and send me the row. Two accounts share a Steam ID and we decide which keeps it first.

### A2. One account per Steam ID (only if A1 showed 0 unique indexes)

```sql
create unique index if not exists users_steam_id_unique on public.users (steam_id);
```

Expected: "Success. No rows returned". This is what lets the server say "already linked to a different account" instead of saving a second copy.

### A3. The guard

```sql
create or replace function public.guard_users_steam_columns()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- Signed-in users and the public key reach this table as 'authenticated' or 'anon'.
  -- The server (service role), scheduled jobs and the SQL editor are other roles.
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT'
       or new.steam_id is distinct from old.steam_id
       or new.steam_name is distinct from old.steam_name
       or new.steam_avatar is distinct from old.steam_avatar then
      raise exception 'Steam account details can only be changed by linking Steam'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_users_steam_columns on public.users;
create trigger guard_users_steam_columns
  before insert or update on public.users
  for each row execute function public.guard_users_steam_columns();

drop policy if exists "Users can create own profile" on public.users;
```

Expected: "Success. No rows returned".

What this doesn't affect: profile edits (theme, tagline, badges, visibility) still work, because they don't touch the Steam columns. The library import, the leaderboard and the old `upsert-user` all write as the service role, so they keep working until Part B replaces `upsert-user`.

### A4. Prove the guard works

This pretends to be a signed-in user editing their own row, inside a test that undoes itself.

```sql
create or replace function pg_temp.guard_test() returns text
language plpgsql as $$
declare
  uid uuid;
  update_result text;
  insert_result text;
begin
  select id into uid from public.users order by created_at limit 1;
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Each attempt is undone even if it gets through (the raise rolls it back).
  begin
    update public.users set steam_name = steam_name || ' (guard test)' where id = uid;
    raise exception 'not_blocked';
  exception when others then
    update_result := case when sqlerrm = 'not_blocked' then 'NOT BLOCKED' else 'blocked (' || sqlerrm || ')' end;
  end;

  begin
    insert into public.users (id, steam_id, steam_name)
    values (gen_random_uuid(), '76561190000000000', 'guard test');
    raise exception 'not_blocked';
  exception when others then
    insert_result := case when sqlerrm = 'not_blocked' then 'NOT BLOCKED' else 'blocked (' || sqlerrm || ')' end;
  end;

  reset role;
  return format('update: %s, insert: %s', update_result, insert_result);
end;
$$;

select pg_temp.guard_test() as result;
```

Expected: both say `blocked (Steam account details can only be changed by linking Steam)`. Anything saying `NOT BLOCKED`: send me the result. Nothing in your data changes either way.

---

## Part B: ship the code

### B1. Merge the Phase 3 pull request

### B2. Deploy `steam-auth` in Lovable

Ask Lovable to deploy the `steam-auth` edge function. Nothing else needs redeploying.

### B3. Publish right away

Publish → Update.

### B4. Delete `upsert-user`

Supabase dashboard → Edge Functions → `upsert-user` → delete. The code no longer calls it, and leaving it deployed would leave the hole open.

**Check it's gone** (PowerShell):

```powershell
try { Invoke-WebRequest -Method POST "https://gwmygthanyycveyqqspr.supabase.co/functions/v1/upsert-user" -UseBasicParsing | Select-Object StatusCode } catch { $_.Exception.Response.StatusCode.value__ }
```

Expected: `404`.

---

## Part C: test

### C1. Re-link your own Steam account

Sign in, go to **/admin/auth-debug** → **Tests** tab → **Re-link Steam Account**. You'll go to Steam (it may skip the login if Steam remembers you), then back to your library with "Steam account linked successfully!".

Then:

```sql
select created_at, metadata
from public.admin_audit_logs
where action = 'steam_link'
order by created_at desc
limit 3;
```

Expected: a row from the last few minutes with your Steam ID.

### C2. The normal button still works

On the page where a new user links Steam (the Link Steam button in the demo banner or onboarding), press it while already linked. It should behave exactly like C1.

### C3. (Optional) Same Steam account, second Unplayed account

If you have both Discord and Twitch: sign in with the one that is **not** your main account, and link the same Steam account. Expected: an error page saying the Steam account is already linked to a different Unplayed account, and nothing changes on either account.

### C4. Old links fail safely

Open this in a browser (any `uid`):

`https://gwmygthanyycveyqqspr.supabase.co/functions/v1/steam-auth?uid=test`

Expected: you land on Unplayed with "This page was out of date". The old flow can't start anymore.

---

## Undo

The code change can be reverted in GitHub (revert the PR, deploy `steam-auth`, publish). If you do that, you'd also need to redeploy `upsert-user` from the reverted code, and the guard would block the old flow's direct write only if it came from the browser, which it didn't (it went through `upsert-user`), so the guard can stay.

To remove the guard itself:

```sql
drop trigger if exists guard_users_steam_columns on public.users;
drop function if exists public.guard_users_steam_columns();
```
