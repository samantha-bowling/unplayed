import { describe, expect, it } from 'vitest';
import { buildInventory } from '../data/inventory';
import { lifetimeReceipt } from './receipt';
import { dustGrade } from './dustGrade';
import { mixedLibrary, row } from '@/test/library-rows';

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

describe('lifetime receipt: best reviewed is the players\' rating', () => {
  const rated = (score: number, percent: number, count: number) => ({ steam_review_score: score, steam_review_percent: percent, steam_review_count: count });
  const receipt = (rows: ReturnType<typeof row>[]) => lifetimeReceipt(buildInventory(rows));

  it('picks the best rated sealed game that clears the Staff Picks bar, with its review count', () => {
    const lines = receipt([
      row('Tiny Perfect', { game: rated(9, 100, 12) }), // too few reviews to count
      row('Loved', { game: rated(8, 94, 48210) }),
      row('Loved More', { game: rated(9, 97, 3100) }),
      row('Played Best', { playtime_minutes: 600, game: rated(9, 99, 90000) }), // opened, so not on this line
    ]);
    const at = lines.findIndex((l) => l.label === 'BEST REVIEWED, UNOPENED');
    expect(lines[at].value).toBe('97%');
    expect(lines[at + 1].label).toBe('  LOVED MORE');
    expect(lines[at + 2].label).toBe('  3,100 STEAM REVIEWS');
  });

  it('leaves the line off when no sealed game clears the bar', () => {
    const lines = receipt([row('Mixed', { game: rated(5, 60, 5000) }), row('Unrated')]);
    expect(lines.some((l) => l.label === 'BEST REVIEWED, UNOPENED')).toBe(false);
  });
});
