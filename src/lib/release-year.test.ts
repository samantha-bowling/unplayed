import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { lifetimeReceipt } from '@/store/lib/receipt';
import { row } from '@/test/library-rows';
import { releaseYear } from '@/utils/date-only';
import { yearsOld } from './pile';

// West of UTC, new Date('2015-01-01') is still December 31, 2014.
describe('release dates in a US time zone', () => {
  const was = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'America/Los_Angeles';
  });
  afterAll(() => {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  });
  const inv = buildInventory([row('New Year', { game: { release_date: '2015-01-01' } })]);

  it('January 1 keeps its year and month', () => {
    expect(new Date('2015-01-01').getFullYear()).toBe(2014); // the trap is on
    expect(releaseYear('2015-01-01')).toBe(2015);
    expect(yearsOld(inv.counted[0], new Date('2026-12-23T20:00:00Z'))).toBe(11);
    expect(lifetimeReceipt(inv).find((l) => l.label === 'OLDEST UNOPENED')?.value).toBe('FROM JAN 2015');
  });

  it('no date, no year', () => {
    expect(releaseYear(null)).toBeNull();
  });
});
