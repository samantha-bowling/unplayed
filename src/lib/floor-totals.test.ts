import { describe, expect, it } from 'vitest';
import { floorLine, floorMoney } from './floor-totals';

describe('floorMoney', () => {
  it('spells out up to six figures, then rounds to K and M', () => {
    expect(floorMoney(1_234_500)).toBe('$12,345');
    expect(floorMoney(41_288_000)).toBe('$413K');
    expect(floorMoney(120_000_000)).toBe('$1.2M');
    expect(floorMoney(300_000_000)).toBe('$3M');
  });
});

describe('floorLine', () => {
  it('shows members, games still in the wrap and their value', () => {
    expect(floorLine({ members: 512, sealed: 31204, valueCents: 41_288_000 })?.map(([v, l]) => `${v} ${l}`)).toEqual([
      '512 MEMBERS',
      '31,204 STILL IN THE WRAP',
      '$413K SITTING THERE',
    ]);
  });

  it('shows nothing rather than zeros', () => {
    expect(floorLine({ members: 0, sealed: 0, valueCents: 0 })).toBeNull();
    expect(floorLine({ members: 3, sealed: 0, valueCents: 0 })).toBeNull();
  });
});
