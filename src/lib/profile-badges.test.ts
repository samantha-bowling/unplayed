import { describe, expect, it } from 'vitest';
import { PROFILE_BADGES } from './profile-badges';

describe('visitor badges for an ANONYMOUS member (exact scores held back, tiers instead)', () => {
  it('dust shows the tier name when the score is hidden', () => {
    expect(PROFILE_BADGES.dust_score.format({ total_dust_score: null, dust_band: 3500 })).toEqual({ label: 'Dust', value: 'Duststorm Warning', subtitle: 'dust level' });
    expect(PROFILE_BADGES.dust_score.format({ total_dust_score: null, dust_band: 0 }).value).toBe('Freshly Polished');
  });

  it('clean score shows the tier name when the score is hidden', () => {
    expect(PROFILE_BADGES.clean_score.format({ clean_score: null, clean_band: 50 })).toEqual({ label: 'Clean Score', value: 'Reasonably Clean', subtitle: 'clean tier' });
  });

  it('exact scores still show when they are sent (public members, owners, before the runbook)', () => {
    expect(PROFILE_BADGES.dust_score.format({ total_dust_score: 3206, dust_band: 1500 }).value).toBe('3,206');
    expect(PROFILE_BADGES.dust_score.format({ total_dust_score: 3206 }).value).toBe('3,206');
    expect(PROFILE_BADGES.clean_score.format({ clean_score: 61, clean_band: 50 })).toMatchObject({ value: '61', subtitle: 'Reasonably Clean' });
  });
});
