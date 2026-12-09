import { describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { buildMembership } from '@/store/lib/membership';
import { mixedLibrary } from '@/test/library-rows';
import { membershipFrom, readSnapshot, sameSnapshot, toSnapshot } from './card-snapshot';
import { CARD_THEMES, DEFAULT_CARD_THEME, cardTheme, themeBand } from './card-themes';

const membership = () => {
  const inv = buildInventory(mixedLibrary());
  return buildMembership(inv, { id: 'user-1', name: 'dustmagnet', tagline: 'Roguelikes at 2am', createdAt: '2014-05-01T00:00:00Z' });
};

describe('card themes', () => {
  it('HOUSE is the default and unknown ids fall back to it', () => {
    expect(DEFAULT_CARD_THEME).toBe('dust_tier');
    expect(cardTheme(null).name).toBe('HOUSE');
    expect(cardTheme('nonsense').name).toBe('HOUSE');
    expect(cardTheme('retro_arcade').name).toBe('ARCADE');
  });

  it('HOUSE keeps the original card colors', () => {
    const house = cardTheme('dust_tier');
    expect(house.ink).toBe('#1b1430');
    expect(house.bands).toEqual(['#a3f7bf', '#ef5dff', '#ffd866']);
    expect(house.chip).toBe('#ffd866');
  });

  it('covers every existing profile_theme value, with unique names and no brand names', () => {
    expect(CARD_THEMES.map((t) => t.id).sort()).toEqual(['dust_tier', 'mint_fresh', 'monochrome', 'retro_arcade', 'steam_classic', 'sunset']);
    expect(new Set(CARD_THEMES.map((t) => t.name)).size).toBe(CARD_THEMES.length);
    CARD_THEMES.forEach((t) => expect(t.name).not.toMatch(/steam/i));
  });

  it('the header band uses the card colors', () => {
    const t = cardTheme('sunset');
    expect(themeBand(t)).toContain(t.ink);
    t.bands.forEach((c) => expect(themeBand(t)).toContain(c));
  });
});

describe('card snapshot', () => {
  it('round-trips what the card prints', () => {
    const m = membership();
    const snap = toSnapshot(m, 'sunset');
    const back = membershipFrom(readSnapshot(JSON.parse(JSON.stringify(snap)))!, 'https://unplayed.wtf/u/user-1');
    expect(back.name).toBe(m.name);
    expect(back.titles).toBe(m.titles);
    expect(back.hours).toBe(m.hours);
    expect(back.number).toBe(m.number);
    expect(back.since).toBe('2014');
    expect(back.grade.grade).toBe(m.grade.grade);
    expect(back.dna.archetype).toBe(m.dna.archetype);
    expect(back.dna.dimensions.map((d) => d.label)).toEqual(m.dna.dimensions.map((d) => d.label));
    expect(back.theme).toBe('sunset');
    expect(back.profileUrl).toBe('https://unplayed.wtf/u/user-1');
  });

  it('with the playtime switch off, the public card has no hours and no fun fact', () => {
    const m = membership();
    const snap = toSnapshot(m, 'sunset', false);
    expect(snap.hours).toBeNull();
    expect(snap.surprisingStat).toBe('');
    const back = membershipFrom(readSnapshot(JSON.parse(JSON.stringify(snap)))!, null);
    expect(back.hours).toBeNull();
    expect(back.titles).toBe(m.titles);
  });

  it('reads a card the database stripped of hours (v_public_profiles with playtime off) as no hours, not 0', () => {
    const snap = toSnapshot(membership(), 'sunset') as Record<string, unknown>;
    delete snap.hours;
    delete snap.surprisingStat;
    const read = readSnapshot(snap)!;
    expect(read.hours).toBeNull();
    expect(read.surprisingStat).toBe('');
    expect(readSnapshot({ ...snap, hours: 12.4 })!.hours).toBe(12);
  });

  it('carries nothing beyond the card (no link, no per-game stats)', () => {
    const snap = toSnapshot(membership(), 'dust_tier');
    expect(Object.keys(snap).sort()).toEqual(['archetype', 'archetypeDescription', 'dims', 'grade', 'hours', 'name', 'number', 'photoUrl', 'since', 'surprisingStat', 'tagline', 'theme', 'titles', 'topGenre', 'v']);
    snap.dims.forEach((d) => expect(Object.keys(d).sort()).toEqual(['label', 'score']));
  });

  it('keeps money off the visitor copy', () => {
    const m = membership();
    const paid = toSnapshot({ ...m, dna: { ...m.dna, surprisingStat: "Your library comes to $1800 at today's prices" } }, 'dust_tier');
    expect(paid.surprisingStat).toBe('');
    expect(readSnapshot({ v: 1, name: 'a', surprisingStat: 'Worth $ 99 to someone' })!.surprisingStat).toBe('');
    const fine = toSnapshot({ ...m, dna: { ...m.dna, surprisingStat: 'You own 12 games from before 2005' } }, 'dust_tier');
    expect(fine.surprisingStat).toBe('You own 12 games from before 2005');
  });

  it('rejects things that are not snapshots', () => {
    expect(readSnapshot(null)).toBeNull();
    expect(readSnapshot('card')).toBeNull();
    expect(readSnapshot({ v: 2, name: 'x' })).toBeNull();
  });

  it('cleans what comes back: lengths, numbers, grade, photo host', () => {
    const s = readSnapshot({ v: 1, name: 'x'.repeat(200), titles: -5, hours: 'lots', grade: 'Z', photoUrl: 'https://evil.example/a.png', since: '20x4', dims: [{ label: 'COLLECTOR', score: 900 }] })!;
    expect(s.name.length).toBe(40);
    expect(s.titles).toBe(0);
    expect(s.hours).toBe(0);
    expect(s.grade).toBe('C');
    expect(s.photoUrl).toBeNull();
    expect(s.since).toBeNull();
    expect(s.dims[0].score).toBe(100);
    expect(readSnapshot({ v: 1, name: 'a', photoUrl: 'https://avatars.steamstatic.com/abc_full.jpg' })!.photoUrl).toBe('https://avatars.steamstatic.com/abc_full.jpg');
  });

  it('only a different card counts as a change', () => {
    const snap = toSnapshot(membership(), 'dust_tier');
    expect(sameSnapshot(JSON.parse(JSON.stringify(snap)), snap)).toBe(true);
    expect(sameSnapshot(null, snap)).toBe(false);
    expect(sameSnapshot({ ...snap, theme: 'sunset' }, snap)).toBe(false);
  });
});
