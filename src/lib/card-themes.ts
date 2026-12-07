/**
 * Membership card themes (board V2MemberVisitor, Sam 2026-12-07). One pick colors the card everywhere
 * it's drawn (Member file, store counter, saved image, visitors) and the public page's header band.
 * The ids are the existing `users.profile_theme` values, so members who already picked a page theme
 * keep it, now on their card. HOUSE (`dust_tier`) is today's card and the default.
 */

export type CardTheme = {
  id: string;
  name: string;
  /** The card's plastic. */
  ink: string;
  /** The three diagonal bands, left to right; also the six DNA bars, in turn. */
  bands: [string, string, string];
  /** UNPLAYED, the archetype and the profile link. */
  title: string;
  /** The MEMBER chip (its text is always dark). */
  chip: string;
  line: string;
};

export const DEFAULT_CARD_THEME = 'dust_tier';

export const CARD_THEMES: CardTheme[] = [
  { id: 'dust_tier', name: 'HOUSE', ink: '#1b1430', bands: ['#a3f7bf', '#ef5dff', '#ffd866'], title: '#a3f7bf', chip: '#ffd866', line: "Today's card. The default." },
  { id: 'steam_classic', name: 'BLUE SCREEN', ink: '#0f1e33', bands: ['#66c0f4', '#2a75bb', '#c7d5e0'], title: '#66c0f4', chip: '#c7d5e0', line: 'Cold CRT blue.' },
  { id: 'mint_fresh', name: 'MINT', ink: '#0f2a1f', bands: ['#a3f7bf', '#5fd39a', '#f6f3ea'], title: '#a3f7bf', chip: '#f6f3ea', line: 'Green felt, fresh plastic.' },
  { id: 'retro_arcade', name: 'ARCADE', ink: '#1a0b2e', bands: ['#ff3c9e', '#9333ea', '#00e5ff'], title: '#ff3c9e', chip: '#00e5ff', line: 'Carpet at the arcade.' },
  { id: 'monochrome', name: 'CARBON', ink: '#141414', bands: ['#f4f4f4', '#9a9a9a', '#4a4a4a'], title: '#f4f4f4', chip: '#f4f4f4', line: 'Black card energy.' },
  { id: 'sunset', name: 'SUNSET', ink: '#2a0f12', bands: ['#ffd866', '#f97316', '#dc2626'], title: '#ffd866', chip: '#ffd866', line: 'Late-summer rental.' },
];

/** The theme for an id; unknown or empty ids get HOUSE. */
export function cardTheme(id: string | null | undefined): CardTheme {
  return CARD_THEMES.find((t) => t.id === id) ?? CARD_THEMES[0];
}

/** The public page's header band: the card's plastic, then its three bands. */
export function themeBand(t: CardTheme): string {
  return `linear-gradient(100deg, ${t.ink} 0 52%, ${t.bands[1]} 52% 70%, ${t.bands[0]} 70% 86%, ${t.bands[2]} 86%)`;
}
