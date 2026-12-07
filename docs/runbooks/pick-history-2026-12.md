# Runbook: pick history saved to the account (`game_picks`), 2026-12

> **Completed 2026-12-07.** Steps 1-3 ran in the Supabase SQL Editor; every result matched.

Board `PhoneMe` (Sam, 2026-12-06): Me's PICK HISTORY follows you across devices, so picks are saved to
the account: the last 50, each with the playtime the game had when it was picked, so Me can say
PLAYED (time since the pick), STILL SEALED (under 3 days) or IGNORED (3+ days, still not played).

`game_picks` was locked in the December security pass (`review-fixes-2026-12.md`): its insert policies
were dropped and insert/update/delete revoked, because inserts were unlimited. This runbook keeps that:
the site never writes to the table. It calls one function, `save_pick`, that checks and caps the write.

## Step 1 (read only): the table as it was

Ran 2026-12-07. 2 rows (2 members, newest May 2025). Columns `id uuid`, `user_id uuid`, `game_id bigint`,
`picked_at timestamptz default now()`, `filters jsonb`. Constraints: primary key, two foreign keys
(`ON DELETE CASCADE`) and **`unique_user_pick: UNIQUE (user_id)`** (one pick per member). RLS on; two
SELECT policies (`auth.uid() = user_id`). `anon` and `authenticated` held SELECT plus TRUNCATE,
TRIGGER and REFERENCES. No triggers. Account deletion already deletes a member's picks.

## Step 2: one pick per member becomes a history

```sql
begin;
alter table public.game_picks drop constraint if exists unique_user_pick;
drop index if exists public.unique_user_pick;
alter table public.game_picks add column if not exists minutes_at_pick integer;
create index if not exists idx_game_picks_user_picked on public.game_picks (user_id, picked_at desc);
drop index if exists public.idx_game_picks_user_id;
revoke truncate, trigger, references on public.game_picks from anon, authenticated;
commit;
```

Result 2026-12-07: three constraints (no `unique_user_pick`); indexes `game_picks_pkey`,
`idx_game_picks_game_id`, `idx_game_picks_user_picked`; grants only `anon: SELECT`,
`authenticated: SELECT`; both policies `SELECT {public} using (auth.uid() = user_id)`.

## Step 3: `save_pick`

```sql
create or replace function public.save_pick(p_game_id bigint)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  minutes integer;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  -- only games in your own library
  select coalesce(ug.playtime_minutes, 0) into minutes
    from public.user_games ug
   where ug.user_id = uid and ug.game_id = p_game_id
   limit 1;
  if not found then
    return false;
  end if;
  -- throttle: the same game twice inside a minute, or 30+ picks in 10 minutes, isn't saved
  if exists (select 1 from public.game_picks
              where user_id = uid and game_id = p_game_id and picked_at > now() - interval '1 minute')
     or (select count(*) from public.game_picks
          where user_id = uid and picked_at > now() - interval '10 minutes') >= 30 then
    return false;
  end if;
  insert into public.game_picks (user_id, game_id, minutes_at_pick) values (uid, p_game_id, minutes);
  -- keep the newest 50
  delete from public.game_picks
   where user_id = uid
     and id not in (select id from public.game_picks where user_id = uid order by picked_at desc limit 50);
  return true;
end;
$$;

revoke all on function public.save_pick(bigint) from public, anon;
grant execute on function public.save_pick(bigint) to authenticated;
```

Result 2026-12-07: `members_can_save` true, `visitors_can_save` false.

Tested first on a local Postgres 16 with a stub schema: own game → saved; same game again → not
saved; a game you don't own → not saved; the 31st pick in 10 minutes → not saved; 80 picks → 50 kept
(the newest); signed out → error.

## How the site uses it

- Today's picker calls `save_pick` after each pick (`savePick` in `src/hooks/use-pick-history.ts`),
  quietly: if it fails, the picker works the same and this browser keeps its own list.
- Me reads the newest 50 rows through the existing "see your own picks" policies
  (`usePickHistory`); `src/lib/pick-history.ts` turns them into PLAYED / STILL SEALED / IGNORED.
- `filters` is unused (moods aren't saved; the function takes only the game).

## Optional check after publish

Shuffle once on Today, then:

```sql
select game_id, picked_at, minutes_at_pick from public.game_picks
 where user_id = (select id from public.users where steam_name ilike '%<your steam name>%' limit 1)
 order by picked_at desc limit 5;
```
