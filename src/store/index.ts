import { lazy, useSyncExternalStore } from 'react';
import { FEATURE_FLAGS } from '@/lib/feature-flags';

/**
 * Unplayed, the store: the player's library as a walk-in retro rental store.
 *
 * Routing (App.tsx): on desktop, a signed-in player's home ("/") is the store; phones always get the
 * classic site. The storefront has a "Classic view" button, the classic header a "Store" link, and the
 * choice sticks per browser (useHomeView). All of it waits on isStoreEnabled().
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

export const StoreHome = lazy(() => import('./StoreHome'));

/** Desktop only: a phone or a small window never gets the 3D store. */
export function isDesktop(): boolean {
  if (typeof window === 'undefined' || typeof matchMedia === 'undefined') return false;
  if (window.innerWidth < 768) return false;
  // a touch screen with no mouse or trackpad anywhere
  return !(matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
}

// ---- the home view preference: 'store' (default where the store is available) or 'classic'
const VIEW_KEY = 'unplayed:view';
const listeners = new Set<() => void>();
function readView(): 'store' | 'classic' {
  try {
    return localStorage.getItem(VIEW_KEY) === 'classic' ? 'classic' : 'store';
  } catch {
    return 'store';
  }
}
export function setHomeView(view: 'store' | 'classic') {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    /* private mode: the choice lasts this page only */
  }
  listeners.forEach((l) => l());
}
/** Whether "/" should show the store for this browser right now. Re-renders when the choice changes. */
export function useStoreIsHome(): boolean {
  const view = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readView,
    () => 'store' as const,
  );
  return view === 'store' && isStoreEnabled() && isDesktop();
}
