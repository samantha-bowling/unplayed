import type { ProfileBadgeType } from './profile-badges';

/**
 * Small, testable pieces of the Classic v2 Member file (board V2Member): the page's settings form,
 * the badge picker's rules and the share links.
 */

export const TAGLINE_MAX = 50;
export const MAX_BADGES = 3;

export type MemberSettings = {
  publicPage: boolean;
  tagline: string;
  featured: ProfileBadgeType;
  glow: boolean;
  badges: ProfileBadgeType[];
  theme: string;
  background: string;
};

type ProfileLike = {
  profile_visibility?: string | null;
  profile_tagline?: string | null;
  profile_main_stat?: string | null;
  show_mint_glow?: boolean | null;
  profile_badge_1?: string | null;
  profile_badge_2?: string | null;
  profile_badge_3?: string | null;
  profile_theme?: string | null;
  background_animation_pack?: string | null;
};

/** The form's starting values, with the same defaults the old customize modal used. */
export function settingsFrom(p: ProfileLike | null | undefined): MemberSettings {
  return {
    publicPage: (p?.profile_visibility ?? 'public') !== 'private',
    tagline: p?.profile_tagline ?? '',
    featured: (p?.profile_main_stat || 'dust_score') as ProfileBadgeType,
    glow: p?.show_mint_glow ?? true,
    badges: [p?.profile_badge_1, p?.profile_badge_2, p?.profile_badge_3].filter(Boolean) as ProfileBadgeType[],
    theme: p?.profile_theme || 'dust_tier',
    background: p?.background_animation_pack || 'gaming',
  };
}

/** The columns to save. */
export function settingsPatch(s: MemberSettings) {
  const badges = s.badges.filter((b) => b !== s.featured).slice(0, MAX_BADGES);
  return {
    profile_visibility: s.publicPage ? ('public' as const) : ('private' as const),
    profile_tagline: s.tagline.trim() || null,
    profile_main_stat: s.featured,
    show_mint_glow: s.glow,
    profile_badge_1: badges[0] ?? null,
    profile_badge_2: badges[1] ?? null,
    profile_badge_3: badges[2] ?? null,
    profile_theme: s.theme,
    background_animation_pack: s.background,
  };
}

export const sameSettings = (a: MemberSettings, b: MemberSettings) => JSON.stringify(settingsPatch(a)) === JSON.stringify(settingsPatch(b));

/** Toggle one extra stat: on or off, never the featured one, at most three. Returns null when full. */
export function toggleBadge(badges: ProfileBadgeType[], id: ProfileBadgeType, featured: ProfileBadgeType): ProfileBadgeType[] | null {
  if (badges.includes(id)) return badges.filter((b) => b !== id);
  if (id === featured) return badges;
  if (badges.length >= MAX_BADGES) return null;
  return [...badges, id];
}

/** Picking a new featured stat drops it from the extras, so it isn't shown twice. */
export const withFeatured = (s: MemberSettings, featured: ProfileBadgeType): MemberSettings => ({ ...s, featured, badges: s.badges.filter((b) => b !== featured) });

/** Share links for a public member file. No emoji: the text reads the same everywhere it lands. */
export function shareLinks(name: string, dust: number, url: string) {
  const text = `${name} on Unplayed: ${dust.toLocaleString('en-US')} dust and counting.`;
  return {
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`,
    reddit: `https://reddit.com/submit?url=${encodeURIComponent(url)}&title=${encodeURIComponent(text)}`,
  };
}

/** How you signed in, from Supabase's app_metadata. */
export function providerLabel(meta: { provider?: string; providers?: string[] } | null | undefined): string {
  const p = meta?.provider ?? meta?.providers?.[0];
  if (!p) return 'UNKNOWN';
  return p === 'email' ? 'EMAIL' : p.toUpperCase();
}

/** Small swatches for the page themes (the theme's Tailwind gradient isn't usable as a plain color). */
export const THEME_SWATCH: Record<string, [string, string]> = {
  dust_tier: ['#5b4a2b', '#2a2118'],
  steam_classic: ['#1b2838', '#2a475e'],
  mint_fresh: ['#2f6b4c', '#1c3a2b'],
  retro_arcade: ['#9333ea', '#ec4899'],
  monochrome: ['#1f2937', '#111827'],
  sunset: ['#f97316', '#dc2626'],
};
