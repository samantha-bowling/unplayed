import { describe, expect, it } from 'vitest';
import { buildInventory } from '../data/inventory';
import { row } from '@/test/library-rows';
import { bothOwn, possessive, steamStorePage, visitWelcome } from './visit';

describe('possessive', () => {
  it('adds the apostrophe the way a sign would', () => {
    expect(possessive('Rosa')).toBe("ROSA'S");
    expect(possessive('James')).toBe("JAMES'");
    expect(possessive('  ')).toBe("THEIR'S");
  });
});

describe('bothOwn', () => {
  const inv = buildInventory([row('One', { game: { id: 1 } }), row('Two', { game: { id: 2 } }), row('Three', { game: { id: 3 } })]);
  it('counts their counted games the visitor owns too', () => {
    expect(bothOwn(new Map([[1, 0], [3, 90], [99, 5]]), inv)).toBe(2);
  });
  it('is zero signed out or with an empty library', () => {
    expect(bothOwn(null, inv)).toBe(0);
    expect(bothOwn(new Map(), inv)).toBe(0);
  });
});

describe('visitWelcome', () => {
  it('names whose shelf it is', () => {
    const inv = buildInventory([row('One'), row('Two')]);
    const lines = visitWelcome('Rosa', inv);
    expect(lines[0]).toBe("Not your shelf. Rosa's.");
    expect(lines[1]).toMatch(/^2 titles, most still sealed/);
  });
  it('says so when their shelves are empty', () => {
    expect(visitWelcome('Rosa', buildInventory([]))[0]).toBe("Rosa's shelves. Empty.");
  });
});

it('steamStorePage', () => {
  expect(steamStorePage(813230)).toBe('https://store.steampowered.com/app/813230/');
});
