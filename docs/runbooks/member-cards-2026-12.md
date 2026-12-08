# Member link previews (card.unplayed.wtf), December 2026

Board `MemberLinks` (option A for member pages). Code: `src/lib/share-card.ts` (the share address,
tested in `share-card.test.ts`), `src/lib/card-image.ts` + `src/hooks/use-card-image.ts` (the picture),
`share/` + `netlify.toml` (the Netlify site), `FEATURE_FLAGS.SHARE_CARDS` (off until step 6).

How it fits together:
- A member's browser draws their card as a 1200×630 picture whenever their saved public card changes
  and uploads it to the public `cards` bucket as `<their id>.jpg`. Going private deletes it; so does
  deleting the account (delete-account function).
- `card.unplayed.wtf/u/<id>` is a Netlify edge function. It reads `v_public_profiles` with the public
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

Each member can add, replace and delete only their own file, `<their id>.jpg`. Reading goes through
the public address, so there's no read policy for anyone else.

```sql
create policy "cards: members add their own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cards' and name = auth.uid()::text || '.jpg');

create policy "cards: members replace their own" on storage.objects
  for update to authenticated
  using (bucket_id = 'cards' and name = auth.uid()::text || '.jpg')
  with check (bucket_id = 'cards' and name = auth.uid()::text || '.jpg');

create policy "cards: members delete their own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'cards' and name = auth.uid()::text || '.jpg');

-- replacing a file (upsert) also needs to see it
create policy "cards: members see their own" on storage.objects
  for select to authenticated
  using (bucket_id = 'cards' and name = auth.uid()::text || '.jpg');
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
select name, metadata->>'size' as bytes, updated_at from storage.objects where bucket_id = 'cards' order by updated_at desc limit 5;
```

Expect a row named `<your id>.jpg`. Open
`https://gwmygthanyycveyqqspr.supabase.co/storage/v1/object/public/cards/<your id>.jpg` to see it.
Other members' pictures appear as they open their own Member file.

## 6. The share address (Netlify, free)

1. netlify.com → sign up (GitHub sign-in is easiest) → **Add new site → Import an existing project →
   GitHub → samantha-bowling/unplayed**. Leave the build settings as they come in (they're read from
   `netlify.toml`) and deploy. You get an address like `something-123.netlify.app`.
2. Open `https://something-123.netlify.app/u/<your id>`: you should land on your member page. (View the
   page source fast, or use step 4's check, to see the tags.)
3. In Netlify: **Domain management → Add a domain → `card.unplayed.wtf`**. It will ask for a CNAME.
4. In Lovable: **Workspace settings → Workspace domains → unplayed.wtf → Configure → DNS records**,
   add a CNAME: name `card`, value `something-123.netlify.app`. Nothing else changes.
5. Back in Netlify, wait for the domain to verify and for HTTPS (a few minutes, sometimes an hour).
6. Check what chat apps will see (the share address answers anyone, so curl works):

```sh
curl -s https://card.unplayed.wtf/u/<your id> | grep -E 'og:(title|image)"'
```

Expect your name in the title and the `cards/<id>.jpg?v=…` picture. A link previewer
(e.g. opengraph.xyz) or a paste into Discord shows the real thing.

7. Tell Claude it works: a one-line PR turns on `SHARE_CARDS`, and from then on SHARE and COPY LINK
   hand out the card.unplayed.wtf address.

Netlify only redeploys when `share/`, `src/lib/share-card.ts` or `netlify.toml` change (the
`ignore` line in `netlify.toml`), so ordinary PRs don't use build minutes.

## Undo

- Turn `SHARE_CARDS` off: share buttons go back to unplayed.wtf links (the share address keeps working
  for links already sent).
- Remove the `card` DNS record in Lovable and delete the Netlify site.
- Database:

```sql
drop policy if exists "cards: members add their own" on storage.objects;
drop policy if exists "cards: members replace their own" on storage.objects;
drop policy if exists "cards: members delete their own" on storage.objects;
drop policy if exists "cards: members see their own" on storage.objects;
-- then empty and delete the bucket from Storage in the dashboard
```
