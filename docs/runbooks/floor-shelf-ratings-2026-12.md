# Runbook: floor shelf on Steam ratings (2026-12)

The front page's picker draws from `public.floor_shelf` (see `floor-shelf-2026-12.md`).
Its first rule kept a game only if it had a **Metacritic score**, which only 17% of
owned games have. Sam (2026-12-07): "I would prefer real reviews over metacritic."
Steam ratings are in `games.steam_review_*` since `steam-ratings-2026-12.md`.

New rule, in place of "has a Metacritic score":

- **Mostly Positive or better** on Steam (`steam_review_score >= 6`) with **500+ reviews**.
- **Under 90% of owners never opened it.** The games at 90%+ came free with something
  else: upgrades handed to owners of the original (ARK: Survival Of The Fittest, Dear
  Esther: Landmark Edition, Hellblade VR), bundled extras (Team Fortress Classic,
  Deathmatch Classic, Ricochet, Day of Defeat, expansion packs) and giveaways. Games
  people bought and haven't got to sit lower (Fallout 89%, Oddworld 82%, KOTOR 64%).
- **Not** "has its own price": tried in preview 2, it also threw out delisted classics
  members own (BioShock, Metro 2033) and the 90% cap already handles the freebies.
- Two bundled multiplayer pieces slip under the cap and are named:
  Half-Life 2: Deathmatch (320), Serious Sam Fusion 2017 (beta) (564310).

Everything else is unchanged (owned by 5+ members, not a game / unreleased out, top
1,000 then top 300, saved table, hourly rebuild, `get_floor_shelf()` the same).

## 1-3. Previews (read-only) — ran 2026-12-08

1. Steam rule + own price: top 40 led by freebies (ARK: SotF 95% never opened, TFC 94%,
   Deathmatch Classic 100%, Ricochet 97%, Tell Me Why 93%).
2. \+ 90% cap: 219 kept / 81 added / 81 dropped; dropped included delisted classics
   (no price), so the price rule went.
3. Without the price rule: 230 kept / 70 added / 70 dropped, 70 of the 300 have no
   Metacritic. Added: KOTOR 1 + 2, Oddworld, Metro 2033 Redux, The Long Dark, Jet Set
   Radio, Dungeon of the Endless, Content Warning, Mafia II DE… Dropped, with reasons:
   bundled expansions and extras at 90%+ never opened (F.E.A.R. expansions, DOOM 3:
   RoE, Dawn of War: Dark Crusade, Fallout Tactics), Mixed ratings (Deus Ex: Invisible
   War 57%, F.E.A.R. 3 68%), and store pages with few reviews (Civilization IV 49, GTA III
   32, GTA: San Andreas 198). HL2: Deathmatch and Serious Sam Fusion (beta) came in at
   the top, hence the two named ids.

## 4. Switch the rule and refill — ran 2026-12-08

Ran with the check inside the same select as the refresh, which read the old shelf (`no_metacritic` 0). Checked through `get_floor_shelf()` afterwards: 300 games, 68 without Metacritic (70 in preview 3 minus the two named ids), no freebies; top: Half-Life 2, Half-Life, GTA V Enhanced, Blue Shift, Fallout, Metro 2033, Borderlands GOTY Enhanced, BioShock 2 Remastered, Opposing Force. The block below has the check split out.


```sql
create or replace function public.refresh_floor_shelf()
returns integer
language plpgsql
security definer
set search_path = pg_temp, public
as $$
declare
  n integer;
begin
  delete from public.floor_shelf;
  insert into public.floor_shelf (id, name, genres, tags, release_date, metacritic_score, header_image, library_capsule, owners, sealed)
  with per_game as (
    select ug.game_id,
           count(*) as owners,
           count(*) filter (where coalesce(ug.playtime_minutes, 0) < 30) as sealed
    from public.user_games ug
    where coalesce(ug.hidden, false) = false
      and ug.removed_at is null
    group by ug.game_id
    having count(*) >= 5
       and count(*) filter (where coalesce(ug.playtime_minutes, 0) < 30) > 0
  ), candidates as (
    select p.owners, p.sealed, g.id, g.name, g.genres, g.tags, g.release_date, g.metacritic_score, g.header_image, g.library_capsule
    from per_game p
    join public.games g on g.id = p.game_id
    where g.steam_review_score >= 6                -- Mostly Positive or better on Steam
      and g.steam_review_count >= 500              -- enough reviews for the percent to mean something
      and p.sealed < 0.9 * p.owners                -- 90%+ never opened = came free with something else
      and g.id not in (320, 564310)                -- HL2: Deathmatch, Serious Sam Fusion 2017 (beta): bundled, not sold alone
    order by p.sealed desc, p.owners desc, g.id
    limit 1000
  )
  select c.id::bigint, c.name::text, c.genres, c.tags, c.release_date::date, c.metacritic_score::integer,
         c.header_image::text, c.library_capsule::text, c.owners, c.sealed
  from candidates c
  where not public.is_not_a_game(c.name, c.tags)
    and (c.release_date is null or c.release_date::date <= current_date)
  order by c.sealed desc, c.owners desc, c.id
  limit 300;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.refresh_floor_shelf() from public, anon, authenticated;

select public.refresh_floor_shelf();

-- Its own statement, so it reads the refilled shelf (a check in the same select as the
-- refresh sees the shelf from before it ran).
select
  (select count(*) from public.floor_shelf) as games_on_shelf,
  (select count(*) from public.floor_shelf where metacritic_score is null) as no_metacritic,
  (select count(*) from public.floor_shelf where id in (320, 564310, 360, 20, 40, 60)) as freebies_left,
  has_function_privilege('anon', 'public.refresh_floor_shelf()', 'execute') as anon_can_refresh,
  has_function_privilege('anon', 'public.get_floor_shelf()', 'execute') as anon_can_read;
```

Expected: `games_on_shelf` 300, `no_metacritic` about 68, `freebies_left` 0,
`anon_can_refresh` false, `anon_can_read` true. The front page shows the new shelf
within the hour (its cache is 1 h); the hourly cron keeps rebuilding with the new rule.

## Undo

Re-run the `create or replace function public.refresh_floor_shelf()` block from
`floor-shelf-2026-12.md` (the Metacritic version), then `select public.refresh_floor_shelf();`.
