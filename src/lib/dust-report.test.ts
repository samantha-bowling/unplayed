import { describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { row } from '@/test/library-rows';
import { dustTier, dustiestGenre, factorAverages, howToImprove, libraryHealth, recommendation } from './dust-report';
import { priciestSealed, receipt, usd } from './damage';

const counted = (rows: ReturnType<typeof row>[]) => buildInventory(rows).counted;

describe('dust report', () => {
  it('names the tier and level the way the DUST DYNASTY cabinet does', () => {
    expect(dustTier(3180)).toMatchObject({ level: 3, name: 'Dust Storm Brewing' });
    expect(dustTier(3180).line).toMatch(/dust/i);
  });

  it('grades library health on share played and average dust', () => {
    expect(libraryHealth(75, 20).status).toBe('EXCELLENT');
    expect(libraryHealth(55, 40).status).toBe('GOOD');
    expect(libraryHealth(35, 40).status).toBe('NEEDS WORK');
    expect(libraryHealth(10, 40).status).toBe('CRITICAL');
  });

  it('finds the dustiest genre with at least three games', () => {
    const items = counted([
      row('R1', { dust_score: 50, game: { genres: ['RPG'] } }),
      row('R2', { dust_score: 40, game: { genres: ['RPG'] } }),
      row('R3', { dust_score: 30, game: { genres: ['RPG'] } }),
      row('S1', { dust_score: 70, game: { genres: ['Sports'] } }),
    ]);
    expect(dustiestGenre(items)).toEqual({ genre: 'RPG', avg: 40, count: 3 });
  });

  it('averages factors over counted games only', () => {
    const rows = [
      { gameId: 1, qualityScore: 10, priceScore: 20, ageScore: 6, genreScore: 4, playtimeFactor: 1 },
      { gameId: 2, qualityScore: 20, priceScore: 10, ageScore: 2, genreScore: 8, playtimeFactor: 0.5 },
      { gameId: 3, qualityScore: 99, priceScore: 99, ageScore: 99, genreScore: 99, playtimeFactor: 9 },
    ];
    expect(factorAverages(rows, new Set([1, 2]))).toEqual({ quality: 15, price: 15, age: 4, genre: 6, playtime: 0.75 });
    expect(factorAverages(rows, new Set())).toBeNull();
  });

  it('suggests the two factors with the most room', () => {
    expect(howToImprove({ backlogConversionScore: 10, recencyScore: 22, sessionDepthScore: 12, diversityScore: 10 })).toBe(
      'open one sealed game this week (conversion), and give one game a proper session (an hour or more) (session depth).',
    );
  });

  it('recommends a series that fills the top five dustiest, else the dustiest game', () => {
    const fallouts = counted([
      row('Fallout 3 GOTY', { dust_score: 68 }),
      row('Planet Coaster', { dust_score: 64 }),
      row('Fallout 2', { dust_score: 62 }),
      row('Fallout Tactics', { dust_score: 61 }),
      row('Fallout: New Vegas', { dust_score: 60 }),
    ]);
    expect(recommendation(fallouts)).toBe('Start with the Fallouts: four of your top five dustiest.');
    expect(recommendation(counted([row('Disco Elysium', { dust_score: 60 }), row('Half-Life 2', { dust_score: 50 })]))).toBe(
      'Start with Disco Elysium: your dustiest sealed game.',
    );
  });
});

describe('the damage', () => {
  const items = counted([
    row('Sealed Pricey', { game: { id: 11, price_cents: 5999 } }),
    row('Sealed Cheap', { game: { id: 12, price_cents: 999 } }),
    row('Played', { playtime_minutes: 600, game: { id: 13, price_cents: 2000 } }),
    row('Free', { game: { id: 14, price_cents: 0 } }),
  ]);

  it('adds up the receipt at today prices', () => {
    const sales = new Map([[11, { appId: 11, initialCents: 5999, finalCents: 2999 }], [13, { appId: 13, initialCents: 2000, finalCents: 1000 }]]);
    expect(receipt(items, sales)).toEqual({
      games: 4,
      priced: 3,
      pricedCents: 8998,
      unpriced: 1,
      avgCents: 2999,
      sealedCents: 6998,
      sealed: 3,
      perHourCents: 900,
      onSale: { count: 1, offCents: 3000 },
    });
    expect(receipt(items).onSale).toBeNull();
  });

  it('lists the priciest sealed games and formats dollars', () => {
    expect(priciestSealed(items).map((i) => i.title)).toEqual(['Sealed Pricey', 'Sealed Cheap']);
    expect(usd(123456)).toBe('$1,234.56');
    expect(usd(88400, true)).toBe('$884');
  });
});
