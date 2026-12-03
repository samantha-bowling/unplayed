import { lazy } from 'react';
import { FEATURE_FLAGS } from '@/lib/feature-flags';

/**
 * Unplayed, the store: the player's library as a walk-in retro rental store.
 *
 * Not routed yet. To mount it (after Phase 4 of the DB work merges):
 *
 *   const StorePage = StoreExperience; // already lazy
 *   <Route path="/store" element={isStoreEnabled() ? <Suspense fallback={null}><StorePage onExit={...} /></Suspense> : <Navigate to="/" />} />
 *
 * three.js only loads with this chunk, so the rest of the app doesn't pay for it.
 * Dev preview without routing: /store-preview.html (see src/store/preview/main.tsx).
 */
export const StoreExperience = lazy(() => import('./StoreExperience'));
export type { StoreExperienceProps } from './StoreExperience';

/** FEATURE_FLAGS.STORE_MODE, or a per-browser opt-in (?store=1 once, or localStorage "unplayed:store" = "1"). */
export function isStoreEnabled(): boolean {
  if (FEATURE_FLAGS.STORE_MODE) return true;
  if (typeof window === 'undefined') return false;
  try {
    const param = new URLSearchParams(window.location.search).get('store');
    if (param === '1') localStorage.setItem('unplayed:store', '1');
    if (param === '0') localStorage.removeItem('unplayed:store');
    return localStorage.getItem('unplayed:store') === '1';
  } catch {
    return false;
  }
}
