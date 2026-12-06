import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildInventory } from '../data/inventory';
import { buildMembership } from './membership';
import { mixedLibrary } from '@/test/library-rows';

afterEach(() => vi.restoreAllMocks());

describe('membership card', () => {
  const inv = buildInventory(mixedLibrary());

  it('counts the same games as the rest of the site (no hidden games, no extras)', () => {
    const m = buildMembership(inv, { id: 'user-1' });
    expect(m.titles).toBe(4);
    expect(m.hours).toBe(42); // (90 + 2400) / 60, rounded; the soundtrack's 10 hours don't count
    expect(m.dna.dimensions.find((d) => d.key === 'collector')?.stat).toBe('4 games owned');
  });

  it('prints the same surprising stat every visit', () => {
    // a library big enough to have several candidate stats
    const big = buildInventory(
      Array.from({ length: 80 }, (_, i) => mixedLibrary()[i % 4]).map((r, i) => ({
        ...r,
        id: `big-${i}`,
        game_id: 1000 + i,
        playtime_minutes: i < 5 ? 15000 : 0,
        games: { ...r.games!, id: 1000 + i, name: `Game ${i}`, price_cents: i % 3 ? 0 : 1999, genres: [`Genre ${i % 17}`] },
      })),
    );
    const stats = new Set<string>();
    for (const r of [0.01, 0.5, 0.99]) {
      vi.spyOn(Math, 'random').mockReturnValue(r);
      stats.add(buildMembership(big, { id: 'user-1' }).dna.surprisingStat);
    }
    expect(stats.size).toBe(1);
  });

  it('the same card number every visit, from the account id', () => {
    expect(buildMembership(inv, { id: 'user-1' }).number).toBe(buildMembership(inv, { id: 'user-1' }).number);
    expect(buildMembership(inv, { id: 'user-1' }).number).not.toBe(buildMembership(inv, { id: 'user-2' }).number);
  });
});
