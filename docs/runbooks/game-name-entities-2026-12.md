# Game names with HTML entities (December 2026)

**The problem:** Steam sends some titles with HTML entities in them. "Sex & Coffee" arrives as `Sex &amp; Coffee`, and a few arrive escaped twice (`&amp;amp;`). We stored them as sent, so the site shows the `&amp;`.

**The fix:**
- **New names:** `supabase/functions/shared/html-entities.ts` decodes names on the way in, in both places names are written: the library import and the game-details enrichment.
- **Stored names:** this runbook cleans them up once, in the four tables that keep a copy of a game's name: `games`, `game_dust_breakdowns`, `steam_app_metadata` and `steam_app_queue`.

**What it decodes:** `&amp;` `&quot;` `&apos;` `&lt;` `&gt;` `&nbsp;` and numeric entities (`&#39;`, `&#x2122;`), up to three passes so double-escaped names come out clean.

**What it leaves alone:** a bare `&` ("AT&T", "Q&A"), anything that isn't a full entity, and invalid numeric entities.

## Order
1. **Deploy two edge functions:** `import-library` and `fetch-steam-app-details`. Then new names arrive clean.
2. **Preview** (read-only).
3. **Clean up** (SQL).
4. **Check.**

No site publish is needed: the web app shows names as stored.

## 2. Preview (read-only)

The decoder exists only for this SQL Editor run (it's created in `pg_temp`), so every block below starts by creating it. Paste the whole block each time.

```sql
create or replace function pg_temp.decode_entities(input text)
returns text
language plpgsql
immutable
as $$
declare
  s text := input;
  before text;
  m text[];
  code bigint;
  pass integer := 0;
begin
  if s is null or position('&' in s) = 0 then
    return s;
  end if;
  loop
    before := s;
    -- numeric: &#39;
    for m in select regexp_matches(s, '&#([0-9]{1,7});', 'g') loop
      code := m[1]::bigint;
      if code > 0 and code <= 1114111 and (code < 55296 or code > 57343) then
        s := replace(s, '&#' || m[1] || ';', chr(code::integer));
      end if;
    end loop;
    -- hex: &#x2122;
    for m in select regexp_matches(s, '&#([xX])([0-9a-fA-F]{1,6});', 'g') loop
      code := ('x' || lpad(m[2], 8, '0'))::bit(32)::bigint;
      if code > 0 and code <= 1114111 and (code < 55296 or code > 57343) then
        s := replace(s, '&#' || m[1] || m[2] || ';', chr(code::integer));
      end if;
    end loop;
    s := replace(s, '&quot;', '"');
    s := replace(s, '&apos;', '''');
    s := replace(s, '&lt;', '<');
    s := replace(s, '&gt;', '>');
    s := replace(s, '&nbsp;', ' ');
    -- last, so "&amp;lt;" takes two passes, like it took two escapes
    s := replace(s, '&amp;', '&');
    pass := pass + 1;
    exit when s = before or pass >= 3;
  end loop;
  return s;
end;
$$;

select id, name as stored, pg_temp.decode_entities(name) as becomes
from public.games
where name is distinct from pg_temp.decode_entities(name)
order by name;
```

Expect a short list: names with `&amp;`, `&#39;` and the like on the left, and clean names on the right. If anything on the right looks wrong, stop and send it to me.

## 3. Clean up

Run as one block. It only changes names that have an entity in them.

```sql
create or replace function pg_temp.decode_entities(input text)
returns text
language plpgsql
immutable
as $$
declare
  s text := input;
  before text;
  m text[];
  code bigint;
  pass integer := 0;
begin
  if s is null or position('&' in s) = 0 then
    return s;
  end if;
  loop
    before := s;
    for m in select regexp_matches(s, '&#([0-9]{1,7});', 'g') loop
      code := m[1]::bigint;
      if code > 0 and code <= 1114111 and (code < 55296 or code > 57343) then
        s := replace(s, '&#' || m[1] || ';', chr(code::integer));
      end if;
    end loop;
    for m in select regexp_matches(s, '&#([xX])([0-9a-fA-F]{1,6});', 'g') loop
      code := ('x' || lpad(m[2], 8, '0'))::bit(32)::bigint;
      if code > 0 and code <= 1114111 and (code < 55296 or code > 57343) then
        s := replace(s, '&#' || m[1] || m[2] || ';', chr(code::integer));
      end if;
    end loop;
    s := replace(s, '&quot;', '"');
    s := replace(s, '&apos;', '''');
    s := replace(s, '&lt;', '<');
    s := replace(s, '&gt;', '>');
    s := replace(s, '&nbsp;', ' ');
    s := replace(s, '&amp;', '&');
    pass := pass + 1;
    exit when s = before or pass >= 3;
  end loop;
  return s;
end;
$$;

update public.games
   set name = pg_temp.decode_entities(name)
 where position('&' in name) > 0
   and name is distinct from pg_temp.decode_entities(name);

update public.game_dust_breakdowns
   set game_name = pg_temp.decode_entities(game_name)
 where position('&' in game_name) > 0
   and game_name is distinct from pg_temp.decode_entities(game_name);

update public.steam_app_metadata
   set name = pg_temp.decode_entities(name)
 where position('&' in name) > 0
   and name is distinct from pg_temp.decode_entities(name);

update public.steam_app_queue
   set name = pg_temp.decode_entities(name)
 where position('&' in name) > 0
   and name is distinct from pg_temp.decode_entities(name);
```

Expected: "Success". The SQL Editor shows the row count of the last statement only.

## 4. Check (read-only)

Names that still have an entity in them (should be 0 in every table):

```sql
select 'games' as table_name, count(*) as names_with_entities
from public.games where name ~ '&(amp|quot|apos|lt|gt|nbsp|#[0-9]+|#[xX][0-9a-fA-F]+);'
union all
select 'game_dust_breakdowns', count(*)
from public.game_dust_breakdowns where game_name ~ '&(amp|quot|apos|lt|gt|nbsp|#[0-9]+|#[xX][0-9a-fA-F]+);'
union all
select 'steam_app_metadata', count(*)
from public.steam_app_metadata where name ~ '&(amp|quot|apos|lt|gt|nbsp|#[0-9]+|#[xX][0-9a-fA-F]+);'
union all
select 'steam_app_queue', count(*)
from public.steam_app_queue where name ~ '&(amp|quot|apos|lt|gt|nbsp|#[0-9]+|#[xX][0-9a-fA-F]+);';
```

A non-zero count left over would be an invalid numeric entity (like `&#0;`), which the cleanup leaves alone on purpose. Send it to me if you see one.

## Undo

The old names aren't kept. If a name came out wrong, set it by hand: `update public.games set name = '...' where id = <app id>;`. The next enrichment of that game also rewrites the name from Steam.
