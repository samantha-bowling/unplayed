# Member link previews (card.unplayed.wtf), December 2026

Board `MemberLinks` (option A for member pages). Code: `src/lib/share-card.ts` (the share address,
tested in `share-card.test.ts`), `src/lib/card-image.ts` + `src/hooks/use-card-image.ts` (the picture),
`share/` (the share address: a Vercel edge function, `share/api/card.ts` + `share/vercel.json`), `FEATURE_FLAGS.SHARE_CARDS` (off until step 7).

**Status (2026-12-08):** steps 1-5 ran (step 3 in its owner-bound form below; Sam's picture saved,
80 KB, owner = her id). Netlify was tried first for step 6 and refused the subdomain: Lovable keeps
unplayed.wtf's DNS on Netlify DNS under its own team, so no other Netlify team can add
`card.unplayed.wtf`. Deno Deploy was next, but Deno announced on 2026-10-09 that Deploy shuts down
six months later (the team joined Cloudflare). Cloudflare Workers need the domain's DNS on Cloudflare.
So the share address runs on Vercel's free Hobby plan (custom domains by CNAME, 1M edge requests a
month; Hobby is for personal, non-commercial use, which Unplayed is today: if it ever makes money,
move to Pro or another host).

How it fits together:
- A member's browser draws their card as a 1200×630 picture whenever their saved public card changes
  and uploads it to the public `cards` bucket as `<their id>.jpg`. Going private deletes it; so does
  deleting the account (delete-account function).
- `card.unplayed.wtf/u/<id>` is a Vercel edge function (`share/api/card.ts`; `share/vercel.json` sends every path to it). It reads `v_public_profiles` with the public
  key (public files only), answers chat apps with the member's name, words and picture, and sends
  people straight on to `unplayed.wtf/u/<id>`. Private, missing or a hiccup: the site-wide card.
- SHARE and COPY PAGE LINK hand out the card.unplayed.wtf address once `SHARE_CARDS` is on.

Run the SQL steps one at a time in the Supabase SQL editor (it shows only the last result).

## 1. Look first (read only)

```sql
select
  (select count(*) from storage.buckets where id = 'cards') as bucket_exists,
  (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'cards:%') as card_policies;
```

Expect `0 | 0`.

## 2. The bucket

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('cards', 'cards', true, 524288, array['image/jpeg'])
on conflict (id) do nothing;
```

Public means anyone can load a picture by its address (that's what chat apps need). Only JPEGs,
at most 512 KB (they come out around 80-100 KB).

If the editor refuses the insert: Storage → New bucket → name `cards`, Public bucket on,
Restrict file size 512 KB, Allowed MIME types `image/jpeg`.

## 3. Who can write

Each member can add, replace, see and delete only their own file: `owner_id` (which storage fills in
from the uploader's sign-in) must be theirs, and the name must be `<their id>.jpg`. Reading goes
through the public address. (The first version tied files to the caller by name only; Lovable's
security scan only recognizes owner or folder checks and flagged it, so this is the owner-bound form.)

```sql
begin;
drop policy if exists "cards: members add their own" on storage.objects;
drop policy if exists "cards: members replace their own" on storage.objects;
drop policy if exists "cards: members delete their own" on storage.objects;
drop policy if exists "cards: members see their own" on storage.objects;

create policy "cards: members add their own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cards' and owner_id = (select auth.uid()::text) and name = (select auth.uid()::text) || '.jpg');

create policy "cards: members replace their own" on storage.objects
  for update to authenticated
  using (bucket_id = 'cards' and owner_id = (select auth.uid()::text))
  with check (bucket_id = 'cards' and owner_id = (select auth.uid()::text) and name = (select auth.uid()::text) || '.jpg');

create policy "cards: members delete their own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'cards' and owner_id = (select auth.uid()::text));

-- replacing a file (upsert) also needs to see it
create policy "cards: members see their own" on storage.objects
  for select to authenticated
  using (bucket_id = 'cards' and owner_id = (select auth.uid()::text));
commit;
```

## 4. Check

```sql
select
  (select public from storage.buckets where id = 'cards') as bucket_public,
  (select file_size_limit from storage.buckets where id = 'cards') as max_bytes,
  (select string_agg(cmd, ',' order by cmd) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'cards:%') as card_policies;
```

Expect `true | 524288 | DELETE,INSERT,SELECT,UPDATE`.

## 5. Publish, then make your picture

1. Publish in Lovable (this PR also changes `delete-account`: let Lovable deploy it).
2. Open your Member file (or Me on your phone) and wait a few seconds.
3. Check the picture landed:

```sql
select name, owner_id, metadata->>'size' as bytes, updated_at from storage.objects where bucket_id = 'cards' order by updated_at desc limit 5;
```

Expect a row named `<your id>.jpg` with your id as `owner_id`. Open
`https://gwmygthanyycveyqqspr.supabase.co/storage/v1/object/public/cards/<your id>.jpg` to see it.
Other members' pictures appear as they open their own Member file.

## 6. The share address (Vercel, free)

**Done 2026-12-08** (from Claude's workspace with the Vercel CLI, signed in as Sam): Vercel team
`unplayed` (Hobby), project **unplayed-card** (`prj_OErdXMR6oWTmCLEZYLCyM8hmyddj`), linked to
samantha-bowling/unplayed, Root Directory `share`, framework Other, production branch `main`.
Ignored Build Step: `git diff --quiet HEAD^ HEAD -- . ../src/lib/share-card.ts` (only `share/` or
`share-card.ts` changes deploy). Live at `https://unplayed-card.vercel.app`. Domain `card.unplayed.wtf`
added (verified, no TXT needed). Preview deployments are behind Vercel Authentication (the default);
production and the custom domain are public.

To do it by hand instead: vercel.com → Add New → Project → import the repo, Root Directory `share`,
Framework Preset Other, deploy; Settings → Domains → add `card.unplayed.wtf`.

The one DNS record (Lovable: **Workspace settings → Workspace domains → unplayed.wtf → Configure →
DNS records**):

| Type | Name | Value |
| --- | --- | --- |
| CNAME | `card` | `e95d5fbb4cf98cfe.vercel-dns-017.com` |

(Vercel's project-specific target; `cname.vercel-dns.com` also works.) Then wait for Vercel to show
the domain as valid and issue the certificate (minutes).

6. Check what chat apps will see:

```sh
curl -s https://card.unplayed.wtf/u/<your id> | grep -E 'og:(title|image)"'
```

Expect your name in the title and the `cards/<id>.jpg?v=…` picture. A link previewer
(e.g. opengraph.xyz) or a paste into Discord shows the real thing.

## 7. Switch the share buttons over

A one-line PR turns on `SHARE_CARDS`: from then on SHARE and COPY PAGE LINK hand out the
card.unplayed.wtf address.

Vercel redeploys on pushes to `main` (no build, so it's quick). To skip deploys when `share/` hasn't changed: Settings → Git → Ignored Build Step → "Only build if there are changes in a folder".

## Undo

- Turn `SHARE_CARDS` off: share buttons go back to unplayed.wtf links (the share address keeps working
  for links already sent).
- Remove the `card` DNS record(s) in Lovable and delete the Vercel project.
- Database:

```sql
drop policy if exists "cards: members add their own" on storage.objects;
drop policy if exists "cards: members replace their own" on storage.objects;
drop policy if exists "cards: members delete their own" on storage.objects;
drop policy if exists "cards: members see their own" on storage.objects;
-- then empty and delete the bucket from Storage in the dashboard
```
