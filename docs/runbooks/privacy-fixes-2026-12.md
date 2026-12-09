# Privacy fixes (2026-12-09)

From the classic review (`claude/classic-review-2026-12-09.md`), findings 1, 2, 4 and 6. Sam's calls (2026-12-09): ANONYMOUS on the leaderboard also hides the exact scores on a public page and in the store (tiers instead of numbers); the playtime switch hides playtime everywhere visitors look.

What changes for visitors:
- **ANONYMOUS members** (leaderboard_visibility = 'anonymous'): `get_public_user_metrics` sends no exact dust or clean score, only the tier floor (`dust_band`, `clean_band`; the page shows the tier name); their store's per-game dust is rounded to the nearest 10, so the boxes don't add up to the exact score on their row; `v_public_profiles` no longer says who is anonymous.
  - Not airtight: someone who runs the dust formula over a public store's games can still estimate a total. It stops matching by reading or adding up the numbers we send.
- **Playtime switch off**: no total hours, no hours on MOST PLAYED, no hours or fun fact on the public card (fun facts can be about hours), and a played game's dust is sent as 0 in the store (its fade, x0.6 / x0.3 / 0, gave away how long it was played).
- **Everyone**: `average_dust_score` is gone from the visitor numbers (total ÷ average = library size; nothing on the page used it).
- Card pictures (`cards/<id>.jpg`, `-store.jpg`): the site now deletes them whenever the page is private, on any browser (before, only on the browser that uploaded them). Step 6 finds any left over.

**Order: merge and publish first, then run the SQL.** The new site reads both the old and the new answers; the old site would show 0 dust for anonymous members if the SQL ran first.

Dry-run on a local Postgres with the review's stub schema (2026-12-09): steps 2-4 applied twice without errors; as anon, an anonymous member with playtime off got no exact scores, no hours, played games at dust 0 and sealed games rounded to 10, and a card without hours or fun fact; a public member's answers were unchanged apart from the dropped average.

Run the SQL steps one at a time in the Supabase SQL editor (it shows only the last result).

## 1. Look first (read only)

```sql
select (select reloptions from pg_class where oid = 'public.v_public_profiles'::regclass) as view_options,
       (select count(*) from pg_proc where proname = 'get_public_user_metrics') as metrics_functions,
       (select count(*) from public.users where leaderboard_visibility = 'anonymous' and profile_visibility = 'public') as anonymous_public,
       (select count(*) from public.users where profile_visibility = 'public' and not store_show_playtime) as public_playtime_off;
```

Expect `metrics_functions` 1. Note `view_options`: step 5 checks they're the same after step 4 (which puts them back itself).

## 2. Visitor numbers and most played

```sql
-- Visitor numbers: no average (total ÷ average = library size); exact dust and clean scores only
-- when the member isn't ANONYMOUS on the leaderboard (else the tier floor); hours only with the
-- playtime switch on.
drop function if exists public.get_public_user_metrics(uuid);

create function public.get_public_user_metrics(p_user_id uuid)
returns table (
  clean_score integer,
  clean_band integer,
  clean_score_tier text,
  clean_streak integer,
  total_playtime_hours numeric,
  recently_played_count integer,
  total_dust_score integer,
  dust_band integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  -- The bands are the floors of the site's tiers (src/store/lib/arcade.ts DUST_TIERS, CLEAN_TIERS).
  select
    case when a.anonymous then null else um.clean_score end,
    case when um.clean_score >= 90 then 90 when um.clean_score >= 75 then 75
         when um.clean_score >= 50 then 50 when um.clean_score >= 25 then 25 else 0 end,
    um.clean_score_tier,
    um.clean_streak,
    case when u.store_show_playtime then um.total_playtime_hours end,
    um.recently_played_count,
    case when a.anonymous then null else um.total_dust_score end,
    case when um.total_dust_score >= 75000 then 75000 when um.total_dust_score >= 35000 then 35000
         when um.total_dust_score >= 15000 then 15000 when um.total_dust_score >= 7500 then 7500
         when um.total_dust_score >= 3500 then 3500 when um.total_dust_score >= 1500 then 1500
         when um.total_dust_score >= 500 then 500 else 0 end
  from public.users u
  join public.user_metrics um on um.user_id = u.id
  cross join lateral (select coalesce(u.leaderboard_visibility, 'off') = 'anonymous' as anonymous) a
  where u.id = p_user_id
    and public.is_profile_public(p_user_id)
  limit 1;
$$;

revoke all on function public.get_public_user_metrics(uuid) from public;
grant execute on function public.get_public_user_metrics(uuid) to anon, authenticated;

-- Most played: the game, but its hours only with the playtime switch on.
create or replace function public.get_public_top_played_game(p_user_id uuid)
returns table(game_name text, playtime_minutes integer)
language plpgsql
stable security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_profile_public(p_user_id) then
    return;
  end if;

  return query
  select g.name::text,
         case when (select u.store_show_playtime from public.users u where u.id = p_user_id)
              then ug.playtime_minutes::integer end
  from public.user_games ug
  join public.games g on g.id = ug.game_id
  where ug.user_id = p_user_id
    and coalesce(ug.hidden, false) = false
    and ug.removed_at is null
    and not public.is_not_a_game(g.name, g.tags)
    and ug.playtime_minutes > 0
  order by ug.playtime_minutes desc, ug.game_id
  limit 1;
end;
$$;
```

Expect "Success. No rows returned". (The function's columns change, so it is dropped and made again with the same grants.)

## 3. The visited store

```sql
-- The visited store. Changed from visit-stores-2026-12: per-game dust and the card.
--   playtime off: a played game's dust is sent as 0 (its fade, x0.6 / x0.3 / 0, gives away how long
--                 it was played), and the card goes without hours or its fun fact.
--   ANONYMOUS on the leaderboard: dust rounded to the nearest 10, so the boxes don't add up to the
--                 exact score on the anonymous row.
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
      'public_card', case when u.store_show_playtime then u.public_card
                          else u.public_card - 'hours' - 'surprisingStat' end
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
        'dust_score', case
          when not u.store_show_playtime and coalesce(ug.playtime_minutes, 0) >= 30 then 0
          when coalesce(u.leaderboard_visibility, 'off') = 'anonymous' then (round(ug.dust_score / 10.0) * 10)::int
          else ug.dust_score end,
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

## 4. The public profile view

Same columns and types as before, so the grants stay; the view's options are read first and put back after.

```sql
-- The public profile view: the leaderboard setting no longer shows (it told visitors who is
-- anonymous), and the card goes without hours or its fun fact while the playtime switch is off.
-- Same columns and types as before, so the grants stay. create or replace view resets a view's
-- options (security_invoker, security_barrier): read them first, put them back after.
do $do$
declare
  opts text[];
begin
  select reloptions into opts from pg_class where oid = 'public.v_public_profiles'::regclass;

  create or replace view public.v_public_profiles as
  select id, steam_name, steam_avatar, steam_id, profile_username, profile_tagline, profile_theme,
         profile_main_stat, profile_badge_1, profile_badge_2, profile_badge_3, background_animation_pack,
         show_mint_glow, profile_visibility,
         case when false then leaderboard_visibility end as leaderboard_visibility,
         created_at,
         case when store_show_playtime then public_card
              else public_card - 'hours' - 'surprisingStat' end as public_card
  from public.users
  where profile_visibility = 'public';

  if opts is not null then
    execute format('alter view public.v_public_profiles set (%s)', array_to_string(opts, ', '));
  end if;
end
$do$;
```

Expect "Success. No rows returned".

## 5. Check (read only)

```sql
select
  (select reloptions from pg_class where oid = 'public.v_public_profiles'::regclass) as view_options,
  (select count(*) from public.v_public_profiles where leaderboard_visibility is not null) as visibility_shown,
  (select count(*) from public.v_public_profiles where public_card ? 'hours'
     and id in (select id from public.users where not store_show_playtime)) as hours_with_playtime_off,
  (select count(*) from public.users u, lateral public.get_public_user_metrics(u.id) m
     where u.leaderboard_visibility = 'anonymous' and m.total_dust_score is not null) as anonymous_exact_scores,
  has_function_privilege('anon', 'public.get_public_user_metrics(uuid)', 'execute') as anon_can_call;
```

Expect `view_options` as in step 1, then `0 | 0 | 0 | true`.

## 6. Card pictures still up for private pages (read only)

```sql
select o.name, o.updated_at
from storage.objects o
join public.users u on o.name in (lower(u.id::text) || '.jpg', lower(u.id::text) || '-store.jpg')
where o.bucket_id = 'cards' and u.profile_visibility <> 'public'
order by o.updated_at desc;
```

Any rows: delete those files in Supabase → Storage → `cards` (storage files can't be deleted from SQL). From now on the owner's next visit to their Member file or Me also deletes them.

## After
- Sam: open a public page as a visitor (VIEW AS VISITOR) with the leaderboard set to ANONYMOUS: FEATURED shows the dust tier name; with the playtime switch off, MOST PLAYED has no hours and the card has no HRS.
