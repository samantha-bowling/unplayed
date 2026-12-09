# Visiting stores (groundwork), December 2026

> **Completed 2026-12-08.** Steps 1-4 ran in the Supabase SQL Editor; every result matched
> (Sam's store: defaults, 91 games, 0 priced, Steam id hidden, anon can call). Later that day step 3
> was re-run with per-game dust always sent (see "Changes" at the bottom); the SQL below is the current one.

Board `VisitStore` (option A). Anyone can walk into a member's store while their page is public; the
member decides what visitors see with four switches. Code: `src/lib/visit-store.ts` (reads the answer,
tested in `visit-store.test.ts`), `src/hooks/use-visitor-store.ts`, the switches in
`src/components/classic/member/StoreVisitorsPanel.tsx`, and `FEATURE_FLAGS.VISIT_STORES` (off until the
inside of a visited store ships in the next PR).

| Switch | Column | Default | Off means |
|---|---|---|---|
| Playtime on the boxes | `store_show_playtime` | on | only SEALED or PLAYED (30+ minutes); no last-played dates |
| The Backlog rooms | `store_show_backlog` | on | the door says STAFF ONLY TODAY |
| Prices on the boxes | `store_show_worth` | off | no prices (at today's prices) on box backs |
| (not offered) | `store_show_wishlist` | off | the Steam id isn't sent; the rack is always on hold in a visit |

`get_visitor_store(member)` hands back the shelf with the switched-off parts already removed, so a
visitor's browser never receives them. Hidden and removed games never leave the database. Per-game dust
is always sent: the store's inspection grade, dusty shading and dustiest shelf need it, and a member's
total dust is already public on the leaderboard and their page.

Dry-run on a local Postgres with stub tables (2026-12-08): columns and grant applied twice without
errors; defaults, private member, unknown id, switches off and on all returned what this page says.

Run the SQL steps one at a time in the Supabase SQL editor (it shows only the last result).

## 1. Look first (read only)

```sql
select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'users' and column_name like 'store_show_%') as switch_columns,
  (select count(*) from pg_proc where proname = 'get_visitor_store') as functions;
```

Expect `0 | 0`.

## 2. The switches

```sql
alter table public.users
  add column if not exists store_show_playtime boolean not null default true,
  add column if not exists store_show_backlog boolean not null default true,
  add column if not exists store_show_worth boolean not null default false,
  add column if not exists store_show_wishlist boolean not null default false;

grant update (store_show_playtime, store_show_backlog, store_show_worth, store_show_wishlist)
  on public.users to authenticated;
```

Expect "Success. No rows returned". Members change only their own row (the existing users policies).

## 3. The visitor's view

```sql
create or replace function public.get_visitor_store(p_member uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'member', jsonb_build_object(
      'id', u.id,
      'name', coalesce(nullif(u.steam_name, ''), u.profile_username),
      'steam_id', case when u.store_show_wishlist then u.steam_id end,
      'created_at', u.created_at,
      'theme', u.profile_theme,
      'public_card', u.public_card
    ),
    'show', jsonb_build_object(
      'playtime', u.store_show_playtime,
      'backlog', u.store_show_backlog,
      'worth', u.store_show_worth,
      'wishlist', u.store_show_wishlist
    ),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ug.id,
        'game_id', ug.game_id,
        'playtime_minutes', case
          when u.store_show_playtime then ug.playtime_minutes
          when coalesce(ug.playtime_minutes, 0) >= 30 then 30
          else 0 end,
        'last_played_date', case when u.store_show_playtime then ug.last_played_date end,
        'dust_score', ug.dust_score,
        'games', jsonb_build_object(
          'id', g.id,
          'name', g.name,
          'genres', g.genres,
          'release_date', g.release_date,
          'header_image', g.header_image,
          'image_url', g.image_url,
          'library_capsule', g.library_capsule,
          'tags', g.tags,
          'price_cents', case when u.store_show_worth then g.price_cents end,
          'metacritic_score', g.metacritic_score,
          'steam_review_score', g.steam_review_score,
          'steam_review_percent', g.steam_review_percent,
          'steam_review_count', g.steam_review_count
        )
      ) order by ug.id)
      from public.user_games ug
      join public.games g on g.id = ug.game_id
      where ug.user_id = u.id
        and ug.removed_at is null
        and coalesce(ug.hidden, false) = false
    ), '[]'::jsonb)
  )
  from public.users u
  where u.id = p_member
    and u.profile_visibility = 'public';
$$;

revoke all on function public.get_visitor_store(uuid) from public;
grant execute on function public.get_visitor_store(uuid) to anon, authenticated;
```

Expect "Success. No rows returned".

## 4. Check (read only)

```sql
select
  s->'show' as show,
  jsonb_array_length(s->'rows') as games,
  (select count(*) from jsonb_array_elements(s->'rows') r where r->'games'->>'price_cents' is not null) as priced,
  s->'member'->>'steam_id' is null as steam_id_hidden,
  (select count(*) from pg_proc p where p.proname = 'get_visitor_store'
     and has_function_privilege('anon', p.oid, 'execute')) as anon_can_call
from (select public.get_visitor_store('6acbbe42-a14d-42f1-9866-b29fc8041b22') as s) x;
```

With Sam's page public: `{"worth": false, "backlog": true, "playtime": true, "wishlist": false}`, games
equal to her library minus hidden and removed games, `priced` 0, `steam_id_hidden` true, `anon_can_call` 1.
If her page is private the first four columns are empty; that's correct too.

## Undo

```sql
drop function if exists public.get_visitor_store(uuid);
alter table public.users
  drop column if exists store_show_playtime,
  drop column if exists store_show_backlog,
  drop column if exists store_show_worth,
  drop column if exists store_show_wishlist;
```

Turn `VISIT_STORES` off first if it's on: the switches panel and the walk-in links read these.

## Changes

- **2026-12-08, dust always sent.** The first version sent per-game dust only with playtime and worth
  both on, so a member on the defaults showed an A on the inspection card (no dust at all). Sam re-ran
  step 3 with `'dust_score', ug.dust_score` (the SQL above); Robert's store then showed his real grade.
- **2026-12-08, wishlist not offered; worth is "Prices on the boxes".** Visitors seeing a member's
  wishlist or on-sale tags would need get-wishlist / get-sales to answer for someone else (a redeploy).
  The wishlist switch left the Member file; the column stays (harmless). The bargain bin is roped off
  and the WISHLISTS rack is on hold in every visit.

- **2026-12-08, the Gift list (board GiftList).** `store_show_wishlist` is offered again, as **Gift list**:
  visitors see the member's Steam wishlist on the rack (<NAME>'S GIFT LIST), with how to gift on Steam and
  ADD <NAME> ON STEAM. No SQL change: `get_visitor_store` already sends `steam_id` only with this switch on
  (and a public page shows the Steam profile link anyway). `get-wishlist` answers `{ for: <member id> }`
  only while their page is public and the switch is on. **Deploy `get-wishlist` before publishing** the
  site: an old function ignores `for` and would hand a signed-in visitor their own wishlist.
