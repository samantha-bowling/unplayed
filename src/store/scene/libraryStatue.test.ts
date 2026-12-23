import { describe, expect, it } from 'vitest';
import { verdict } from './libraryStatue';

describe("the library statue's pick", () => {
  const sealed = [{ title: 'One' }, { title: 'Two' }, { title: 'Three' }];
  it('names a sealed game, whatever the roll', () => {
    [0, 0.4, 0.99, 1].forEach((roll) => {
      const said = verdict(sealed, 0, roll).join(' ');
      expect(sealed.some((g) => said.includes(`toward ${g.title}.`))).toBe(true);
    });
  });
  it('has nothing to pick when every game has been played', () => {
    expect(verdict([], 3)).toHaveLength(1);
  });
});
