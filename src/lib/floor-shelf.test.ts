import { describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { ownersLine, rankShelf, sealedPercent, shelfAsLibrary, type ShelfRow } from './floor-shelf';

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

  it('ranks by how many members haven\'t played it, or by share among widely owned games', () => {
    const rows = [
      row(1, { owners: 355, sealed: 182 }),
      row(2, { owners: 99, sealed: 88 }),
      row(3, { owners: 168, sealed: 149 }),
      row(4, { owners: 200, sealed: 149 }),
      row(5, { owners: 100, sealed: 80 }),
    ];
    expect(rankShelf(rows, 'most').map((r) => r.id)).toEqual([1, 4, 3, 2, 5]);
    expect(rankShelf(rows, 'share').map((r) => r.id)).toEqual([3, 5, 4, 1]);
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it('writes the share as a whole percent', () => {
    expect(sealedPercent({ owners: 355, sealed: 182 })).toBe(51);
    expect(sealedPercent({ owners: 1000, sealed: 1 })).toBe(1);
    expect(sealedPercent({ owners: 0, sealed: 0 })).toBe(0);
  });
});
