# Runbook: card snapshot for visitors (`users.public_card`), 2026-12

Board `V2MemberVisitor` (Sam, 2026-12-07): someone else's public member file shows their membership card.
Visitors can't read another member's library, so the member's own browser saves a **card snapshot**:
exactly what's printed on the card (name, type, bars, titles, hours, grade, member no., since, tagline,
theme). The Member file writes it (`src/lib/card-snapshot.ts`); the visitor page reads it through
`v_public_profiles`, which only has rows for public files.

Until step 3 is run, the save fails quietly and visitor pages show without the card. Nothing else breaks.

Run each step in the Supabase SQL Editor, one paste at a time, and report the result.

## Step 1 (read only): the view as it is now

```sql
select pg_get_viewdef('public.v_public_profiles'::regclass, true) as def,
       (select reloptions from pg_class where oid = 'public.v_public_profiles'::regclass) as options,
       has_table_privilege('authenticated', 'public.users', 'UPDATE') as members_can_update_users;
```

Expected: `def` lists the 16 columns in step 3 (without `public_card`) and `where profile_visibility = 'public'`;
`options` is empty (null). If `def` lists other columns or `options` isn't empty, stop: step 3 must be
rewritten to match. `members_can_update_users` was **false** on the live database (2026-12-07): members'
update rights are granted per column, so the new column needs the grant in step 4.

## Step 2: the column, kept small and shaped

```sql
alter table public.users add column if not exists public_card jsonb;
alter table public.users drop constraint if exists users_public_card_shape;
alter table public.users add constraint users_public_card_shape
  check (public_card is null or (jsonb_typeof(public_card) = 'object' and pg_column_size(public_card) <= 4096));
```

A real snapshot is about 1 KB.

## Step 3: add it to the public view (at the end; everything else unchanged)

```sql
create or replace view public.v_public_profiles as
select id, steam_name, steam_avatar, steam_id, profile_username, profile_tagline, profile_theme,
       profile_main_stat, profile_badge_1, profile_badge_2, profile_badge_3, background_animation_pack,
       show_mint_glow, profile_visibility, leaderboard_visibility, created_at, public_card
from public.users
where profile_visibility = 'public';
```

`create or replace` keeps the view's existing grants.

## Step 4 (read only): who can do what

```sql
select has_column_privilege('authenticated', 'public.users', 'public_card', 'UPDATE') as members_can_save,
       has_table_privilege('anon', 'public.v_public_profiles', 'SELECT') as visitors_can_read;
```

Expected: `visitors_can_read` true. `members_can_save` will be false on the live database (column-level
grants, see step 1): run `grant update (public_card) on public.users to authenticated;` and check again.

## Step 5 (read only, after opening your own Member file once)

```sql
select count(*) filter (where public_card is not null) as cards_saved,
       count(*) filter (where public_card is not null and profile_visibility = 'public') as cards_visitors_see
from public.users;
```

Expected: at least 1 (yours). Then open your file with `?as=visitor` to see what others see.

## Notes

- The snapshot is self-reported, like the tagline: the check constraint keeps it an object under 4 KB and
  the app cleans it on read (`readSnapshot`), but it's never used for rankings.
- A private file's snapshot stays in `users` and is never in the view.
- Undo: `alter table public.users drop column public_card cascade;` then re-run step 3 without `public_card`
  (the cascade drops the view, so recreate it and `grant select on public.v_public_profiles to authenticated, anon;`).
