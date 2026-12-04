# Phase 4 runbook: cleanup

**What's in the pull request** (no visible change except the first two items):

- **Safety net.** If any page or widget crashes, you get a "Something went wrong" card with Reload and Go home buttons instead of a blank page. It clears itself when you navigate. After a publish, a tab that was already open sometimes can't load a page's new code; the page now reloads itself once to pick up the new version.
- **Home library buttons work.** The Library card on the home page had Hide, Note and Mark played buttons that did nothing. They now do the same as in Library › Games.
- **Link Steam button.** It no longer gets stuck on "loading" if starting the link fails. It also called React hooks in an order React doesn't allow, which can crash the page when it switches between hidden and shown.
- **Dead code.** 58 files that nothing on the site loads were removed: old components, the unused `hooks/refresh/` set, and old utilities. This was checked by tracing everything the site and the store preview actually load. Unused shadcn UI building blocks were kept, because Lovable expects them.
- **Lint.** `npm run lint` used to crash on a config error. It now runs:
  - **Errors:** 2, both in the design session's store code, left for them.
  - **Warnings:** 96, mostly loose `any` types, fixed gradually as files are touched.
  - **Deno code** in `supabase/functions` is excluded; `deno check` covers it.
- **Kept on purpose:** the Lovable editor script in `index.html`. Its own comment says not to remove it, and you use Lovable's editor.

## 1. Ship it

1. Merge the pull request.
2. Publish (Publish → Update). There are no edge functions to deploy.
3. Check the home page, Library and Leaderboard load as usual.

## 2. Drop the unused `game_estimates` table

Nothing in the app, the edge functions or the database functions reads or writes it (checked against the 2026-12-03 export).

```sql
select count(*) as rows_in_game_estimates from public.game_estimates;
```

Note the number, for the record. Then:

```sql
drop table if exists public.game_estimates;
```

Expected: "Success. No rows returned". If it errors because something depends on the table, send me the error and nothing will have changed.
