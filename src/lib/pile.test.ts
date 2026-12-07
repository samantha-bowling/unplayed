import { beforeEach, describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { row } from '@/test/library-rows';
import { canTonight, deck, emptyDay, factorBars, localDay, pileGames, readPile, savePile, setTonight, shortlist, swipe, yearsOld } from './pile';

const inv = () =>
  buildInventory([
    row('Newer Sealed', { dust_score: 30, game: { release_date: '2020-01-01' } }),
    row('Old Sealed', { dust_score: 50, game: { release_date: '2004-11-16' } }),
    row('Dusty Sealed', { dust_score: 90, game: { release_date: '2015-03-01' } }),
    row('No Date', { dust_score: 10, game: { release_date: null } }),
    row('Played', { playtime_minutes: 600, game: { release_date: '2001-01-01' } }),
    row('Ignored', { hidden: true, game: { release_date: '2000-01-01' } }),
    row('Some Demo', { game: { release_date: '1999-01-01' } }),
  ]);

describe('the pile', () => {
  beforeEach(() => localStorage.clear());

  it('is counted games still in the wrap (no played, ignored or extras)', () => {
    expect(pileGames(inv()).map((i) => i.title).sort()).toEqual(['Dusty Sealed', 'Newer Sealed', 'No Date', 'Old Sealed']);
  });

  it('deals oldest first (no date last) or dustiest first', () => {
    const i = inv();
    expect(deck(i, 'oldest', emptyDay()).map((g) => g.title)).toEqual(['Old Sealed', 'Dusty Sealed', 'Newer Sealed', 'No Date']);
    expect(deck(i, 'dustiest', emptyDay()).map((g) => g.title)).toEqual(['Dusty Sealed', 'Old Sealed', 'Newer Sealed', 'No Date']);
  });

  it('swiped games leave the deck; a game is in tonight or later, never both', () => {
    const i = inv();
    const [first, second] = deck(i, 'oldest', emptyDay());
    let p = swipe(emptyDay(), first.key, true);
    p = swipe(p, second.key, false);
    expect(deck(i, 'oldest', p).map((g) => g.title)).toEqual(['Newer Sealed', 'No Date']);
    p = swipe(p, first.key, false);
    expect(p.tonight).toEqual([]);
    expect(p.later).toEqual([second.key, first.key]);
  });

  it('the shortlist skips games played since', () => {
    const i = inv();
    const old = pileGames(i).find((g) => g.title === 'Old Sealed')!;
    const p = swipe(swipe(emptyDay(), old.key, true), 'gone-from-library', true);
    expect(shortlist(i, p).map((g) => g.title)).toEqual(['Old Sealed']);
  });

  it('lists last for the day only', () => {
    const today = new Date(2026, 11, 7, 21, 0);
    const p = swipe(emptyDay(today), 'ug-1', true);
    savePile('u1', p);
    expect(readPile('u1', today).tonight).toEqual(['ug-1']);
    expect(readPile('u1', new Date(2026, 11, 8, 9, 0))).toEqual({ day: '2026-12-08', tonight: [], later: [] });
    localStorage.setItem('unplayed:pile:u1', 'not json');
    expect(readPile('u1', today)).toEqual(emptyDay(today));
  });

  it('uses the local date', () => {
    expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('years on the shelf', () => {
    const i = inv();
    const old = pileGames(i).find((g) => g.title === 'Old Sealed')!;
    const none = pileGames(i).find((g) => g.title === 'No Date')!;
    expect(yearsOld(old, new Date(2026, 11, 7))).toBe(22);
    expect(yearsOld(none)).toBeNull();
  });

  it('factor bars scale to the biggest factor', () => {
    expect(factorBars(null)).toBeNull();
    const bars = factorBars({ qualityScore: 10, priceScore: 5, ageScore: 20, genreScore: 0 })!;
    expect(bars.map((b) => [b.label, b.width])).toEqual([
      ['QUALITY', 0.5],
      ['PRICE', 0.25],
      ['AGE', 1],
      ['GENRE', 0],
    ]);
  });

  it('TONIGHT toggles a game on and off the list, and only pile games qualify', () => {
    const p = setTonight(swipe(emptyDay(), 'a', false), 'a', true);
    expect(p.tonight).toEqual(['a']);
    expect(p.later).toEqual([]);
    expect(setTonight(p, 'a', false).tonight).toEqual([]);
    const sealed = { played: false, hidden: false, extra: false };
    expect(canTonight(sealed)).toBe(true);
    expect(canTonight({ ...sealed, played: true })).toBe(false);
    expect(canTonight({ ...sealed, hidden: true })).toBe(false);
    expect(canTonight({ ...sealed, extra: true })).toBe(false);
  });
});
