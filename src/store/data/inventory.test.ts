import { describe, expect, it } from 'vitest';
import { aisleCount, buildInventory } from './inventory';
import { mixedLibrary, row } from '@/test/library-rows';

describe('store inventory: what counts', () => {
  const inv = buildInventory(mixedLibrary());

  it('quotes counted games only: not hidden, not extras (the classic site\'s numbers)', () => {
    expect(inv.total).toBe(4);
    expect(inv.playedCount).toBe(2);
    expect(inv.counted.map((i) => i.title).sort()).toEqual(['Played A Bit', 'Played A Lot', 'Sealed RPG', 'Sealed Shooter']);
  });

  it('extras stay on the shelves, hidden games go to the stockroom', () => {
    expect(inv.shelved.length).toBe(6);
    expect(inv.shelved.filter((i) => i.extra).map((i) => i.title).sort()).toEqual(['Sealed RPG Demo', 'Sealed RPG Soundtrack']);
    expect(inv.stockroom.map((i) => i.title)).toEqual(['Hidden Strategy']);
  });

  it('the aisles add up to the total, with the extras still on them', () => {
    expect(inv.aisles.reduce((n, a) => n + aisleCount(a), 0)).toBe(inv.total);
    expect(inv.aisles.reduce((n, a) => n + a.items.length, 0)).toBe(6);
  });

  it('owned counts every row, for "anything imported?" checks', () => {
    expect(inv.owned).toBe(7);
    // a library of nothing but a demo has been imported, but has no titles to quote
    const demoOnly = buildInventory([row('Just A Demo')]);
    expect(demoOnly.owned).toBe(1);
    expect(demoOnly.total).toBe(0);
  });

  it('empty', () => {
    expect(buildInventory([])).toMatchObject({ total: 0, playedCount: 0, owned: 0, counted: [] });
  });
});
