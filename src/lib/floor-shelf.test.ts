import { describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { ownersLine, shelfAsLibrary, type ShelfRow } from './floor-shelf';

const row = (id: number, over: Partial<ShelfRow> = {}): ShelfRow => ({
  id,
  name: `Game ${id}`,
  genres: ['Action'],
  tags: ['Horror', 'Atmospheric'],
  release_date: '2014-05-01',
  metacritic_score: 88,
  header_image: null,
  library_capsule: null,
  owners: 412,
  sealed: 333,
  ...over,
});

describe('floor shelf', () => {
  it('turns into a library where every game is sealed and counted', () => {
    const inv = buildInventory(shelfAsLibrary([row(10), row(20), row(30)]));
    expect(inv.counted).toHaveLength(3);
    expect(inv.counted.every((i) => !i.played)).toBe(true);
    expect(inv.counted.map((i) => i.appId).sort()).toEqual([10, 20, 30]);
    expect(inv.counted[0].metacritic).toBe(88);
  });

  it("says how many own it and how many haven't played it", () => {
    expect(ownersLine({ owners: 412, sealed: 333 })).toBe("412 members own it. 81% haven't played it.");
    expect(ownersLine({ owners: 1250, sealed: 1250 })).toBe('1,250 members own it. Not one of them has played it.');
    expect(ownersLine({ owners: 300, sealed: 1 })).toBe("300 members own it. 1% haven't played it.");
    expect(ownersLine(undefined)).toBeNull();
  });
});
