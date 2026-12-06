import { describe, expect, it } from 'vitest';
import type { StoreItem } from '../data/inventory';
import { arcadeName, cleanTier, cleanTotal, dustBonuses, dustLevel } from './arcade';

const item = (over: Partial<StoreItem>): StoreItem => ({ genres: [], playtimeMinutes: 0, metacritic: null, priceCents: null, releaseDate: null, ...over }) as StoreItem;
const NOW = Date.parse('2026-12-05T00:00:00Z');

describe('dust levels (the DUST DYNASTY cabinet and the Dust Report)', () => {
  it('names the tier and level at the boundaries', () => {
    expect(dustLevel(0)).toMatchObject({ level: 1, name: 'Freshly Polished' });
    expect(dustLevel(499)).toMatchObject({ level: 1 });
    expect(dustLevel(500)).toMatchObject({ level: 2, name: 'Light Dusting' });
    expect(dustLevel(3180)).toMatchObject({ level: 3, name: 'Dust Storm Brewing', next: { level: 4, toGo: 320 } });
    expect(dustLevel(1_000_000)).toMatchObject({ level: 8, of: 8, name: 'Mythical Archive', next: null, progress: 1 });
  });

  it('progress runs 0..1 through a level', () => {
    expect(dustLevel(1500).progress).toBe(0);
    expect(dustLevel(2500).progress).toBe(0.5);
  });
});

describe('clean tiers', () => {
  it('uses the classic site tiers', () => {
    expect(cleanTier(0)).toBe('Filthy Casual');
    expect(cleanTier(54)).toBe('Reasonably Clean');
    expect(cleanTier(90)).toBe('Pristine Collection');
  });

  it('the four weighted parts add up to the score', () => {
    expect(cleanTotal({ conversion: 10, recency: 22, depth: 12, diversity: 10, streakDays: 3 })).toBe(54);
  });
});

describe('one game\'s dust, factor by factor (port of calculate_enhanced_dust_score)', () => {
  it('an old, acclaimed, pricey RPG nobody opened', () => {
    const d = dustBonuses(item({ releaseDate: '2004-11-16', metacritic: 96, priceCents: 6999, genres: ['RPG'] }), NOW);
    expect(d).toEqual({ age: 30, critic: 20, price: 15, genre: 10, factor: 1, score: 75 });
  });

  it('playing it shrinks the multiplier', () => {
    const base = { releaseDate: '2020-01-01', metacritic: 80, priceCents: 1999, genres: ['Action'] };
    expect(dustBonuses(item({ ...base, playtimeMinutes: 0 }), NOW).factor).toBe(1);
    expect(dustBonuses(item({ ...base, playtimeMinutes: 20 }), NOW).factor).toBe(0.9);
    expect(dustBonuses(item({ ...base, playtimeMinutes: 90 }), NOW).factor).toBe(0.6);
    expect(dustBonuses(item({ ...base, playtimeMinutes: 400 }), NOW).factor).toBe(0.1);
  });

  it('missing data falls back to the middle, and the score stays 1..100', () => {
    const d = dustBonuses(item({}), NOW);
    expect(d).toMatchObject({ age: 15, critic: 6, price: 2, genre: 7 });
    expect(dustBonuses(item({ playtimeMinutes: 10_000 }), NOW).score).toBeGreaterThanOrEqual(1);
  });
});

describe('arcade names', () => {
  it('upper case, letters and digits only, cut to fit', () => {
    expect(arcadeName('sam_v')).toBe('SAMV');
    expect(arcadeName("Baldur's Gate 3", 9)).toBe('BALDURS G');
    expect(arcadeName('???')).toBe('???');
    expect(arcadeName('✨✨')).toBe('???');
  });
});
