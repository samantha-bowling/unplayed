import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { readSnapshot } from '@/lib/card-snapshot';
import { drawShareImage, drawStoreImage } from '@/lib/card-image';
import { CARD_BUCKET, cardFile, cardVersion, storeCardFile } from '@/lib/share-card';

/** This browser's note of which card version it last uploaded (or 'removed'), so it uploads once per change. */
const noteKey = (id: string) => `unplayed:card-image:${id}`;
const readNote = (id: string) => {
  try {
    return localStorage.getItem(noteKey(id));
  } catch {
    return null;
  }
};
const writeNote = (id: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(noteKey(id));
    else localStorage.setItem(noteKey(id), v);
  } catch {
    // private mode: it just uploads again next time
  }
};

/** Members whose pictures this page load has already asked storage to delete. */
const removedThisLoad = new Set<string>();

/**
 * Keeps the member's link-preview pictures in step with their saved public card (see src/lib/share-card.ts):
 * `cards/<id>.jpg` for their page and `cards/<id>-store.jpg` for their store link. Draws and uploads both
 * when the card changes, and deletes both whenever the page is private (once per page load). Runs on the Member file and phone
 * Me, alongside useCardSnapshot. The note says which card version is up, with "+store" once both are
 * (a note without it, from before store links, uploads both again once).
 *
 * `isPublic` is null while the profile is still loading (do nothing yet). Quiet on failure: before
 * the bucket exists (runbook docs/runbooks/member-cards-2026-12.md) the upload just fails.
 */
export function useCardImage(userId: string | null | undefined, savedCard: unknown, isPublic: boolean | null) {
  useEffect(() => {
    if (!userId || isPublic === null) return;
    const note = readNote(userId);
    if (!isPublic) {
      // Always ask (once per page load), whatever this browser's note says: the pictures may have
      // been uploaded from another device or before this browser's storage was cleared, and a
      // delete of files that aren't there is harmless.
      if (removedThisLoad.has(userId)) return;
      removedThisLoad.add(userId);
      void supabase.storage
        .from(CARD_BUCKET)
        .remove([cardFile(userId), storeCardFile(userId)])
        .then(({ error }) => {
          if (!error) writeNote(userId, 'removed');
          else removedThisLoad.delete(userId);
        });
      return;
    }
    removedThisLoad.delete(userId); // public again: going private later in this page load deletes again
    const snapshot = readSnapshot(savedCard);
    if (!snapshot) return;
    const version = `${cardVersion(savedCard)}+store`;
    if (note === version) return;
    let cancelled = false;
    // after a pause, so a card that is still settling (theme preview, library loading) uploads once
    const t = window.setTimeout(async () => {
      try {
        const [page, store] = await Promise.all([drawShareImage(snapshot), drawStoreImage(snapshot)]);
        if (cancelled) return;
        const put = (file: string, blob: Blob) => supabase.storage.from(CARD_BUCKET).upload(file, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '300' });
        const [a, b] = await Promise.all([put(cardFile(userId), page), put(storeCardFile(userId), store)]);
        // the store picture needs the runbook's step 2 (policies that allow <id>-store.jpg); until then only
        // the page picture lands, and the note stays short so both go up again next visit
        if (!a.error && !b.error) writeNote(userId, version);
      } catch {
        // a canvas that couldn't be saved (photo without CORS) or no bucket yet: try again next visit
      }
    }, 2500);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [userId, savedCard, isPublic]);
}
