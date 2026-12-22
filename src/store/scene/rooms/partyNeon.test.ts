import { describe, expect, it } from 'vitest';
import { NEON_LETTERS, NEON_SHOWS } from './partyNeon';

describe('the neon sign', () => {
  it('has a letter for every one in LET\'S PARTY UP, in order', () => {
    expect(NEON_LETTERS.map((l) => l.word)).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2]);
  });

  it.each(Object.entries(NEON_SHOWS))('%s lights every letter and never flashes one more than three times in a second', (_, show) => {
    NEON_LETTERS.forEach((l) => {
      const on: number[] = [];
      let was = true;
      let lit = false;
      for (let r = 0; r < show.len; r += 0.01) {
        const now = show.lit(r, l);
        if (now) lit = true;
        if (now && !was) on.push(r);
        was = now;
      }
      expect(lit).toBe(true);
      on.forEach((r) => expect(on.filter((q) => q >= r && q < r + 1).length).toBeLessThanOrEqual(3));
    });
  });
});
