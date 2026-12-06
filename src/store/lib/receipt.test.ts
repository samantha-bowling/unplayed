import { describe, expect, it } from 'vitest';
import { buildInventory } from '../data/inventory';
import { lifetimeReceipt } from './receipt';
import { dustGrade } from './dustGrade';
import { mixedLibrary } from '@/test/library-rows';

const inv = buildInventory(mixedLibrary());
const line = (label: string) => lifetimeReceipt(inv).find((l) => l.label === label)?.value;

describe('lifetime receipt: counted games only', () => {
  it('leaves out hidden games and extras', () => {
    expect(line('TITLES IN LIBRARY')).toBe('4');
    expect(line('SHELF VALUE*')).toBe('$119.96'); // 59.99 + 29.99 + 9.99 + 19.99
    expect(line('NEVER OPENED')).toBe('2');
    expect(line('  ...WORTH*')).toBe('$89.98');
    expect(line('HOURS LOGGED')).toBe('41.5'); // 90 + 2400 minutes; the soundtrack's 600 don't count
  });
});

describe('dust grade: counted games only', () => {
  it('totals and averages the same games as the classic Dust Score', () => {
    const g = dustGrade(inv);
    expect(g).toMatchObject({ total: 110, titles: 4, sealed: 2, average: 27.5, grade: 'C' });
    expect(g.dustiest.map((i) => i.title)).toEqual(['Sealed RPG', 'Sealed Shooter', 'Played A Bit', 'Played A Lot']);
  });
});
