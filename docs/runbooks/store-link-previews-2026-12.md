# Store link previews (card.unplayed.wtf/u/<id>/store), December 2026

> **Completed 2026-12-08.** Steps 1-5 ran: both policies allow `<id>-store.jpg`, `delete-account` redeployed,
> Sam's two pictures uploaded (80 KB + 117 KB) and her store link's live preview checked.

Board `MemberLinks`, option C for store links: the storefront at night, the member's name on a banner,
their card tilted bottom right. Same pattern as the member link previews
(`docs/runbooks/member-cards-2026-12.md`): the member's own browser draws the picture from their saved
public card and uploads it, now as a second file, `cards/<id>-store.jpg`, beside `cards/<id>.jpg`.

Code: `src/lib/card-image.ts` (`drawStoreImage`), `src/hooks/use-card-image.ts` (uploads both, deletes
both when the page goes private), `src/lib/share-card.ts` (`/u/<id>/store`: "Walk into <name>'s store ·
Unplayed", the store picture, the site card while it's missing or the page is private),
`src/lib/member-link.ts` (`storeShareUrl`), COPY STORE LINK in the Member file's "YOUR STORE, FOR
VISITORS" panel, in the SHARE menu at the top of it and on the membership card in the store, and `delete-account` (removes both files).

The share address (Vercel) deploys itself when this merges (`share-card.ts` changed).

Dry-run on a local Postgres with a `storage.objects` stub (2026-12-08): own `<id>.jpg` and
`<id>-store.jpg` allowed; any other name, someone else's name, or renaming your file to another name
refused; step 2 runs twice without errors.

Run the SQL steps one at a time in the Supabase SQL editor (it shows only the last result).

## 1. Look first (read only)

```sql
select policyname, cmd, coalesce(with_check, '') like '%-store.jpg%' as allows_store
from pg_policies
where schemaname = 'storage' and tablename = 'objects' and policyname like 'cards:%'
order by policyname;
```

Expect four rows (add, delete, replace, see), all `false`.

## 2. Let members upload their store picture too

```sql
begin;
drop policy if exists "cards: members add their own" on storage.objects;
drop policy if exists "cards: members replace their own" on storage.objects;

create policy "cards: members add their own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'cards' and owner_id = (select auth.uid()::text)
    and name in ((select auth.uid()::text) || '.jpg', (select auth.uid()::text) || '-store.jpg'));

create policy "cards: members replace their own" on storage.objects
  for update to authenticated
  using (bucket_id = 'cards' and owner_id = (select auth.uid()::text))
  with check (bucket_id = 'cards' and owner_id = (select auth.uid()::text)
    and name in ((select auth.uid()::text) || '.jpg', (select auth.uid()::text) || '-store.jpg'));
commit;
```

Expect "Success. No rows returned". Delete and see are owner-only already, so they cover the new file.

## 3. Check (read only)

Run step 1 again. Expect the same four rows, with `allows_store` true for "members add their own" and
"members replace their own".

## 4. Redeploy delete-account (Lovable)

So deleting an account removes `<id>-store.jpg` too.

## 5. After publishing

Open your Member file once (it uploads both pictures a few seconds after the page settles), then:

```sql
select name, octet_length(metadata::text) > 0 as has_metadata, (metadata->>'size')::int as bytes
from storage.objects
where bucket_id = 'cards' and name like '6acbbe42-a14d-42f1-9866-b29fc8041b22%'
order by name;
```

Expect two rows: `…22.jpg` and `…22-store.jpg`, each well under 512 KB. Then paste
`https://card.unplayed.wtf/u/6acbbe42-a14d-42f1-9866-b29fc8041b22/store` into a chat.

## Undo

Put back the one-name policies from `member-cards-2026-12.md` step 3. Store links then show the site
card (the picture never uploads); nothing else changes.
