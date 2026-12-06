import { describe, expect, it } from 'vitest';
import { transformUserGameData } from './transformUnplayedData';
import { mixedLibrary } from '@/test/library-rows';

describe('dashboard and picker data: counted games only', () => {
  it('leaves out hidden games and extras', () => {
    const d = transformUserGameData(mixedLibrary());
    expect(d.gamesList.map((g) => g.name).sort()).toEqual(['Played A Bit', 'Played A Lot', 'Sealed RPG', 'Sealed Shooter']);
  });
});
