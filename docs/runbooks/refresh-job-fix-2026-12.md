# Refresh job fix (Dec 23, 2026)

**What broke:** `refresh-saved-numbers` last succeeded on Dec 22 at 12:05 UTC. Since then the runs we looked at all hit the 120-second limit. A cancelled run rolls back everything it did, so each run started on the same 40 oldest users again and nobody's saved numbers moved. On Dec 23, 486 of 487 users' numbers were over 12 hours old.

**What this does:**
- Makes the "is this a game?" rules cheap to run. Their answers don't change; the script compares old and new on every game first and stops if any differ.
- Ends each run after 45 seconds and keeps the work done so far.

Paste the whole block into the Supabase SQL editor and run it once:

```sql
-- Gets the 10-minute refresh of everyone's saved numbers working again.
-- Paste it all into the SQL editor and run it once. It replaces four functions and changes no
-- library data. If the faster rules disagree with the old one on any game, nothing is changed.
begin;

create temp table rules_before on commit drop as
select id, public.is_software_tags(tags) as software, public.is_not_a_game(name, tags) as not_a_game
from public.games;

-- 1. The same three rules for what counts as a game, without the per-game startup cost.
--    (No "set search_path" on these: that setting is what stops Postgres from folding a rule
--    into the query. They use only built-in functions and full names, so they don't need it.)
create or replace function public.is_extra_title(p_name text)
returns boolean
language sql
immutable
parallel safe
as $$
  select coalesce(p_name ~* '\m(demo|public test server|test server|playtest|dedicated server|soundtrack|sdk)\M', false)
$$;

create or replace function public.is_software_tags(p_tags text[])
returns boolean
language sql
immutable
parallel safe
as $$
  select coalesce(
    array[lower(btrim(p_tags[1])), lower(btrim(p_tags[2])), lower(btrim(p_tags[3])),
          lower(btrim(p_tags[4])), lower(btrim(p_tags[5]))]
      && array['software','utilities','benchmark','software training']
    or (
      array[lower(btrim(p_tags[1])), lower(btrim(p_tags[2])), lower(btrim(p_tags[3])),
            lower(btrim(p_tags[4])), lower(btrim(p_tags[5]))]
        && array['game development']
      and not array[lower(btrim(p_tags[1])), lower(btrim(p_tags[2])), lower(btrim(p_tags[3])),
                    lower(btrim(p_tags[4])), lower(btrim(p_tags[5]))]
        && array['management','simulation','economy','building','sandbox','strategy',
                 'board game','tabletop','action','puzzle']
    ),
    false)
$$;

create or replace function public.is_not_a_game(p_name text, p_tags text[])
returns boolean
language sql
immutable
parallel safe
as $$
  select public.is_extra_title(p_name) or public.is_software_tags(p_tags)
$$;

do $$
declare
  n integer;
begin
  select count(*) into n
  from public.games g
  join rules_before b on b.id = g.id
  where b.software is distinct from public.is_software_tags(g.tags)
     or b.not_a_game is distinct from public.is_not_a_game(g.name, g.tags);
  if n > 0 then
    raise exception 'The faster rules disagree on % games, so nothing was changed.', n;
  end if;
end;
$$;

-- 2. Stop after 45 seconds and keep what's done. Before, a run that reached the 120-second
--    limit lost all its work, and the next run started on the same users again.
create or replace function public.refresh_stale_saved_numbers(
  p_limit integer default 40,
  p_max_age interval default interval '12 hours'
)
returns integer
language plpgsql
security definer
set search_path = pg_temp, public
set statement_timeout = '120s'
as $$
declare
  u uuid;
  n integer := 0;
  started timestamptz := clock_timestamp();
begin
  for u in
    select x.user_id
    from (
      select ug.user_id, max(ug.updated_at) as changed_at
      from public.user_games ug
      group by ug.user_id
    ) x
    left join public.user_metrics m on m.user_id = x.user_id
    where m.last_calculated is null
       or m.last_calculated < now() - p_max_age
       or x.changed_at > m.last_calculated - interval '5 minutes'
    order by m.last_calculated asc nulls first
    limit p_limit
  loop
    exit when clock_timestamp() - started > interval '45 seconds';
    begin
      perform public.calculate_user_metrics_with_clean_score_internal(u);
      perform public.refresh_user_dust_breakdowns_internal(u);
      n := n + 1;
    exception when others then
      raise warning 'refresh_stale_saved_numbers: user % failed: %', u, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;

commit;

select 'Done. The job picks this up on its next run.' as result;
```

Expected: `Done. The job picks this up on its next run.`

## Check, about two hours later

```sql
select count(*) as users_with_old_numbers
from (select distinct user_id from public.user_games) x
left join public.user_metrics m on m.user_id = x.user_id
where m.last_calculated is null or m.last_calculated < now() - interval '12 hours';
```

Expected: near 0.

## Undo

Run the function blocks again from `software-not-a-game-2026-12.md` (steps 1 and 2), `numbers-fixes-2026-12.md` (step 1, `is_extra_title`) and `numbers-fixes-2-2026-12.md` (`refresh_stale_saved_numbers`).
