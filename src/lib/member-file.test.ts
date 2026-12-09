import { describe, expect, it } from 'vitest';
import { providerLabel, sameSettings, settingsFrom, settingsPatch, shareLinks, toggleBadge, withFeatured } from './member-file';

describe('member file settings', () => {
  it('defaults match the old customize modal', () => {
    expect(settingsFrom(null)).toEqual({ publicPage: true, tagline: '', featured: 'dust_score', glow: true, badges: [], theme: 'dust_tier', background: 'gaming' });
  });

  it('reads and writes the same columns', () => {
    const p = { profile_visibility: 'private', profile_tagline: 'Roguelikes at 2am', profile_main_stat: 'total_playtime', show_mint_glow: false, profile_badge_1: 'top_genre', profile_badge_2: null, profile_badge_3: 'clean_score', profile_theme: 'sunset', background_animation_pack: 'none' };
    const s = settingsFrom(p);
    expect(s.badges).toEqual(['top_genre', 'clean_score']);
    expect(settingsPatch(s)).toEqual({ ...p, profile_badge_2: 'clean_score', profile_badge_3: null });
  });

  it('a blank tagline saves as null, trimmed', () => {
    expect(settingsPatch({ ...settingsFrom(null), tagline: '   ' }).profile_tagline).toBeNull();
    expect(settingsPatch({ ...settingsFrom(null), tagline: ' hi ' }).profile_tagline).toBe('hi');
  });

  it('notices changes', () => {
    const a = settingsFrom(null);
    expect(sameSettings(a, { ...a })).toBe(true);
    expect(sameSettings(a, { ...a, glow: false })).toBe(false);
  });

  it('extra stats: toggle, never the featured one, at most three', () => {
    expect(toggleBadge([], 'top_genre', 'dust_score')).toEqual(['top_genre']);
    expect(toggleBadge(['top_genre'], 'top_genre', 'dust_score')).toEqual([]);
    expect(toggleBadge([], 'dust_score', 'dust_score')).toEqual([]);
    expect(toggleBadge(['top_genre', 'clean_score', 'clean_streak'], 'total_games', 'dust_score')).toBeNull();
  });

  it('a new featured stat leaves the extras', () => {
    const s = { ...settingsFrom(null), badges: ['top_genre', 'clean_score'] as const };
    expect(withFeatured({ ...s, badges: [...s.badges] }, 'clean_score').badges).toEqual(['top_genre']);
  });

  it('share links carry the url and no emoji', () => {
    const l = shareLinks('SAM_V', 3180, 'https://unplayed.wtf/u/abc');
    expect(l.x).toContain(encodeURIComponent('https://unplayed.wtf/u/abc'));
    expect(decodeURIComponent(l.reddit)).toContain('SAM_V on Unplayed: 3,180 dust and counting.');
    expect(/\p{Extended_Pictographic}/u.test(decodeURIComponent(l.x))).toBe(false);
  });

  it('leaves the dust out when it is hidden from visitors', () => {
    const l = shareLinks('SAM_V', null, 'https://unplayed.wtf/u/abc');
    expect(decodeURIComponent(l.x)).toContain('SAM_V on Unplayed.');
    expect(decodeURIComponent(l.x)).not.toContain('dust');
  });

  it('names the sign-in provider', () => {
    expect(providerLabel({ provider: 'discord' })).toBe('DISCORD');
    expect(providerLabel({ providers: ['twitch'] })).toBe('TWITCH');
    expect(providerLabel(null)).toBe('UNKNOWN');
  });
});
