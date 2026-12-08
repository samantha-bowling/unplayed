# Runbook: minimum system requirements on the box back (`games.min_requirements`), 2026-12

**Why:** pick a game up in the store and the back of the box shows its MINIMUM SYSTEM REQUIREMENTS, the way
90s PC boxes printed them: OS, CPU, memory, video, storage (Sam: always shown, "that's how it was back in
the day"). Steam's appdetails has them (`pc_requirements.minimum`, HTML); nothing saved them until now.

**After this:**

- `games.min_requirements` (jsonb) holds each game's five lines, cleaned (`supabase/functions/shared/requirements.ts`):
  `{ os, cpu, memory, video, storage }`, or `{ text }` for old store pages without labelled lines.
  `null` = not looked up yet; `{}` = Steam lists none.
- The enrichment job (`fetch-steam-app-details`) fills it for every game it enriches from now on.
- The rest fill **lazily**: the first time anyone picks a game up, the new public function `steam-requirements`
  asks Steam once and saves it onto that game's row, so everyone after gets it from the database. No backfill:
  the database stays small (about 200 bytes a game that's actually been looked at, not all ~24k).
- Since 2026-12-08 it (and `steam-trailers`) only asks Steam about games already in `games`: both are public,
  and Steam limits `appdetails` by IP, so an open lookup would let anyone spend the project's quota. A game
  outside `games` (a wishlisted game no member owns) answers `{ requirements: null, unlisted: true }` and the box
  says the Steam page lists them.
- The site doesn't read the column directly (the box back asks `steam-requirements`), so publishing before
  step 1 only means the box says the requirements aren't on file yet.

**Order matters:** run step 1 **before** deploying the functions. Enrichment writes the new column, and the
database refuses a write to a column that doesn't exist yet.

**Your time:** about 5 minutes. Cost: nothing. Steam calls: one per game the first time it's picked up.

Run every SQL block in the Supabase **SQL Editor**, one at a time.

---

## 1. Add the column (safe any time)

```sql
alter table public.games add column if not exists min_requirements jsonb;
```

## 2. Check it (read only)

```sql
select
  (select data_type from information_schema.columns
    where table_schema = 'public' and table_name = 'games' and column_name = 'min_requirements') as column_type,
  (select count(*) from public.games where min_requirements is not null) as filled,
  (select count(*) from public.games) as games;
```

Expect `jsonb`, `0` filled at first, and your games count.

## 3. Deploy the functions

From the repo (Supabase CLI): `supabase functions deploy steam-requirements --no-verify-jwt` and
`supabase functions deploy fetch-steam-app-details`. (`supabase/config.toml` already marks
`steam-requirements` as public, like `steam-trailers`.)

## 4. Check it works

Pick any game up in the store: the box back shows MINIMUM SYSTEM REQUIREMENTS after a moment. Then:

```sql
select id, name, min_requirements from public.games where min_requirements is not null order by id desc limit 5;
```

## Undo

```sql
alter table public.games drop column if exists min_requirements;
```

(Redeploy the previous `fetch-steam-app-details` first, or enrichment will fail writing the column.)
