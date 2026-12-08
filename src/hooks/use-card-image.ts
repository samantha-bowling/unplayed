import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { readSnapshot } from '@/lib/card-snapshot';
import { drawShareImage } from '@/lib/card-image';
import { CARD_BUCKET, cardFile, cardVersion } from '@/lib/share-card';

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

/**
 * Keeps the member's link-preview picture (`cards/<id>.jpg`, see src/lib/share-card.ts) in step with
 * their saved public card: draws and uploads it when the card changes, and deletes it when the page
 * goes private. Runs on the Member file and phone Me, alongside useCardSnapshot.
 *
 * `isPublic` is null while the profile is still loading (do nothing yet). Quiet on failure: before
 * the bucket exists (runbook docs/runbooks/member-cards-2026-12.md) the upload just fails.
 */
export function useCardImage(userId: string | null | undefined, savedCard: unknown, isPublic: boolean | null) {
  useEffect(() => {
    if (!userId || isPublic === null) return;
    const note = readNote(userId);
    if (!isPublic) {
      if (!note || note === 'removed') return;
      void supabase.storage
        .from(CARD_BUCKET)
        .remove([cardFile(userId)])
        .then(({ error }) => {
          if (!error) writeNote(userId, 'removed');
        });
      return;
    }
    const snapshot = readSnapshot(savedCard);
    if (!snapshot) return;
    const version = cardVersion(savedCard);
    if (note === version) return;
    let cancelled = false;
    // after a pause, so a card that is still settling (theme preview, library loading) uploads once
    const t = window.setTimeout(async () => {
      try {
        const blob = await drawShareImage(snapshot);
        if (cancelled) return;
        const { error } = await supabase.storage
          .from(CARD_BUCKET)
          .upload(cardFile(userId), blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '300' });
        if (!error) writeNote(userId, version);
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
