import { lazy, useSyncExternalStore } from 'react';
import { FEATURE_FLAGS } from '@/lib/feature-flags';

/**
 * Unplayed, the store: the player's library as a walk-in retro rental store.
 *
 * Routing (App.tsx): signed in on desktop, "/" is the store; signed out, everyone gets the classic front
 * page, whose hero is a loop of the storefront with LOOK AROUND (desktop) → /store?in=1, straight inside
 * with sample stock. Phones always get the classic site. The storefront and Options have a way to the
 * classic site, the classic header a "The store" link, and a member's choice sticks per browser
 * (useHomeView). All of it waits on isStoreEnabled().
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

const loadStoreHome = () => import('./StoreHome');
export const StoreHome = lazy(loadStoreHome);
/** Start downloading the store's code early: the pointer is on a button that opens it. A failure waits for the real click. */
export const preloadStore = () => void loadStoreHome().catch(() => {});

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
/**
 * Make the store or the classic site this browser's home. By default "/" switches right away; with
 * `nextTime`, it's only saved (Options' "open in the store next time" shouldn't throw you out mid-visit).
 */
export function setHomeView(view: 'store' | 'classic', opts: { nextTime?: boolean } = {}) {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    /* private mode: the choice lasts this page only */
  }
  if (!opts.nextTime) listeners.forEach((l) => l());
}
/** The saved home for this browser (the store unless "classic" was chosen). */
export const getHomeView = readView;
/**
 * Search engines and link-preview fetchers: they get the classic landing (it's the page with the
 * words), even where a person would get the storefront.
 */
export function isCrawler(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|lighthouse/i.test(navigator.userAgent);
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
