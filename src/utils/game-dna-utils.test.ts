import { afterEach, describe, expect, it } from 'vitest';
import { buildGameDNA, gameAgeData } from './game-dna-utils';
import type { UserMetrics } from '@/hooks/use-user-metrics';

const metrics = (over: Partial<UserMetrics>): UserMetrics => ({
  totalGames: 10, unplayedGames: 10, playedGames: 0, totalDustScore: 750, averageDustScore: 75,
  cleanScore: 0, cleanScoreTier: '', cleanStreak: 0, totalLibraryValueCents: 0, unplayedValueCents: 0,
  totalPlaytimeHours: 0, recentlyPlayedCount: 0, lastCalculated: '', ...over,
});
const dna = (m: Partial<UserMetrics>, seed?: string) =>
  buildGameDNA({ metrics: metrics(m), genreStats: [], spendingMetrics: null, gameAgeData: { avgYearsOld: 0, vintagePct: 0 }, seed });

describe('Hoarder', () => {
  it('reaches 100 when every game is unplayed and carries the most dust a game can (75)', () => {
    expect(dna({}).dimensions.find((d) => d.key === 'hoarder')?.score).toBe(100);
  });
});

describe('surprising stat', () => {
  it('is the same every time for the same seed', () => {
    const m = { unplayedGames: 60, totalPlaytimeHours: 2000, totalGames: 100 };
    expect(new Set(Array.from({ length: 10 }, () => dna(m, 'user-1').surprisingStat)).size).toBe(1);
  });
});

describe('game ages (Retro Gamer)', () => {
  const tz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = tz;
  });

  it('reads release dates as calendar days, so January 1 is the right year west of UTC', () => {
    process.env.TZ = 'America/Los_Angeles';
    const now = new Date(2026, 11, 5);
    expect(gameAgeData(['2016-01-01'], now)).toEqual({ avgYearsOld: 10, vintagePct: 0 });
    expect(gameAgeData(['2015-01-01'], now)).toEqual({ avgYearsOld: 11, vintagePct: 100 });
  });

  it('skips unknown dates and games not out yet', () => {
    const now = new Date(2026, 11, 5);
    expect(gameAgeData([null, '', 'not a date', '2026-12-25', '2006-12-05'], now)).toEqual({ avgYearsOld: 20, vintagePct: 100 });
    expect(gameAgeData([], now)).toEqual({ avgYearsOld: 0, vintagePct: 0 });
  });
});
