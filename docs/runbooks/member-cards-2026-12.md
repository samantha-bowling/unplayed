# Member link previews (card.unplayed.wtf), December 2026

Board `MemberLinks` (option A for member pages). Code: `src/lib/share-card.ts` (the share address,
tested in `share-card.test.ts`), `src/lib/card-image.ts` + `src/hooks/use-card-image.ts` (the picture),
`share/deno.ts` (the share address, on Deno Deploy), `FEATURE_FLAGS.SHARE_CARDS` (off until step 7).

**Status (2026-12-08):** steps 1-5 ran (step 3 in its owner-bound form below; Sam's picture saved,
80 KB, owner = her id). Netlify was tried first for step 6 and refused the subdomain: Lovable keeps
unplayed.wtf's DNS on Netlify DNS under its own team, so no other Netlify team can add
`card.unplayed.wtf`. The share address moved to Deno Deploy (free plan: custom domains, 1M requests/month).

How it fits together:
- A member's browser draws their card as a 1200×630 picture whenever their saved public card changes
  and uploads it to the public `cards` bucket as `<their id>.jpg`. Going private deletes it; so does
  deleting the account (delete-account function).
- `card.unplayed.wtf/u/<id>` is a small Deno Deploy app (`share/deno.ts`). It reads `v_public_profiles` with the public
  key (public files only), answers chat apps with the member's name, words and picture, and sends
  people straight on to `unplayed.wtf/u/<id>`. Private, missing or a hiccup: the site-wide card.
- SHARE and COPY LINK hand out the card.unplayed.wtf address once `SHARE_CARDS` is on.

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
security scan only recognises owner or folder checks and flagged it, so this is the owner-bound form.)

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

## 6. The share address (Deno Deploy, free)

1. console.deno.com → sign in with GitHub → **New app** → pick **samantha-bowling/unplayed**.
   Entrypoint: `share/deno.ts`. No build command, no install step. Production branch: `main`.
   Deploy. You get an address like `unplayed-cards.<your-org>.deno.net`.
2. Open `https://<that address>/u/<your id>`: you should land on your member page.
3. In the app's **Settings → Domains**, add `card.unplayed.wtf` and choose the **CNAME** method. It
   shows two CNAME records (one for the domain, one `_acme-challenge` for the certificate).
4. In Lovable: **Workspace settings → Workspace domains → unplayed.wtf → Configure → DNS records**,
   add both CNAMEs exactly as Deno shows them (name `card` and name `_acme-challenge.card`). Nothing
   else changes.
5. Back in Deno, verify the domain and provision the certificate (Let's Encrypt; minutes, sometimes
   up to an hour).
6. Check what chat apps will see:

```sh
curl -s https://card.unplayed.wtf/u/<your id> | grep -E 'og:(title|image)"'
```

Expect your name in the title and the `cards/<id>.jpg?v=…` picture. A link previewer
(e.g. opengraph.xyz) or a paste into Discord shows the real thing.

## 7. Switch the share buttons over

A one-line PR turns on `SHARE_CARDS`: from then on SHARE and COPY LINK hand out the
card.unplayed.wtf address.

Deno Deploy redeploys on every push to `main`; the app is one small file, so that's quick and free.

## Undo

- Turn `SHARE_CARDS` off: share buttons go back to unplayed.wtf links (the share address keeps working
  for links already sent).
- Remove the two `card` DNS records in Lovable and delete the Deno Deploy app.
- Database:

```sql
drop policy if exists "cards: members add their own" on storage.objects;
drop policy if exists "cards: members replace their own" on storage.objects;
drop policy if exists "cards: members delete their own" on storage.objects;
drop policy if exists "cards: members see their own" on storage.objects;
-- then empty and delete the bucket from Storage in the dashboard
```
