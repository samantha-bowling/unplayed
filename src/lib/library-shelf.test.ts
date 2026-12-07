import { describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { mixedLibrary, row } from '@/test/library-rows';
import {
  DEFAULT_SHELF,
  SHELF_GROUPS,
  notCountedKind,
  pageWindow,
  rowMeta,
  shelfAlsoCounts,
  shelfGroupCounts,
  shelfIntro,
  shelfItems,
  shelfList,
  shelfMoodCounts,
  shelfShowCounts,
  type ShelfQuery,
} from './library-shelf';

const q = (over: Partial<ShelfQuery> = {}): ShelfQuery => ({ ...DEFAULT_SHELF, ...over });
const titles = (items: { title: string }[]) => items.map((i) => i.title);

describe('library shelves', () => {
  const inv = buildInventory(mixedLibrary());
  const items = shelfItems(inv);

  it('has every game you own: counted, extras and ignored', () => {
    expect(items).toHaveLength(7);
  });

  it('defaults to unplayed, dustiest first, ignored games left out, extras kept', () => {
    expect(titles(shelfList(items, q()))).toEqual(['Sealed RPG', 'Sealed RPG Demo', 'Sealed Shooter']);
  });

  it('shows ignored games when HIDE IGNORED is off, and played ones on PLAYED / EVERYTHING', () => {
    expect(titles(shelfList(items, q({ hideIgnored: false })))).toContain('Hidden Strategy');
    expect(titles(shelfList(items, q({ show: 'played' })))).toEqual(['Played A Bit', 'Played A Lot', 'Sealed RPG Soundtrack']);
    expect(shelfList(items, q({ show: 'all', hideIgnored: false }))).toHaveLength(7);
  });

  it('sorts by name, playtime, last played, price today and age', () => {
    const all = q({ show: 'all' });
    expect(titles(shelfList(items, { ...all, sort: 'name' }))[0]).toBe('Played A Bit');
    expect(titles(shelfList(items, { ...all, sort: 'playtime' }))[0]).toBe('Played A Lot');
    expect(titles(shelfList(items, { ...all, sort: 'price' }))[0]).toBe('Sealed RPG');
    expect(titles(shelfList(items, { ...all, sort: 'oldest' }))[0]).toBe('Sealed RPG');
    const last = (key: string) => (key === inv.shelved.find((i) => i.title === 'Played A Bit')!.key ? '2026-12-05T00:00:00Z' : null);
    expect(titles(shelfList(items, { ...all, sort: 'lastPlayed' }, last))[0]).toBe('Played A Bit');
  });

  it('searches titles, ignoring case and accents', () => {
    const lib = shelfItems(buildInventory([row('Pokémon-ish Adventure'), row('Other Game')]));
    expect(titles(shelfList(lib, q({ q: 'POKEMON' })))).toEqual(['Pokémon-ish Adventure']);
  });

  it('takes several moods as either-or, and counts each mood on its own', () => {
    const lib = shelfItems(
      buildInventory([
        row('Cozy One', { game: { tags: ['Relaxing', 'Singleplayer'] } }),
        row('Spooky One', { game: { tags: ['Horror', 'Co-op'] } }),
        row('Story One', { game: { tags: ['Story Rich', 'Singleplayer'] } }),
      ]),
    );
    expect(titles(shelfList(lib, q({ moods: ['cozy', 'spooky'], sort: 'name' })))).toEqual(['Cozy One', 'Spooky One']);
    expect(shelfMoodCounts(lib, q({ moods: ['cozy'] }), ['cozy', 'spooky'])).toEqual([1, 1]);
    const players = SHELF_GROUPS.find((g) => g.id === 'players')!;
    expect(shelfGroupCounts(lib, q(), players)).toEqual([2, 0, 1]);
  });

  it('tags software and extras as not counted', () => {
    expect(notCountedKind({ extra: true, tags: ['Utilities', 'Software'] })).toBe('SOFTWARE');
    expect(notCountedKind({ extra: true, tags: [] })).toBe('EXTRA');
    expect(notCountedKind({ extra: false, tags: [] })).toBeNull();
  });

  it('says what is on the shelf', () => {
    expect(shelfIntro(inv)).toBe("4 games. 2 still in the wrap. 2 on the shelf aren't counted (software and extras). 1 ignored.");
  });

  it('pages: first, last and a window around the current page', () => {
    expect(pageWindow(1, 4)).toEqual([1, 2, 3, 4]);
    expect(pageWindow(9, 20)).toEqual([1, null, 7, 8, 9, 10, 11, null, 20]);
  });

  it('counts SHOW options with everything else applied', () => {
    expect(shelfShowCounts(items, q())).toEqual({ unplayed: 3, played: 3, all: 6 });
    expect(shelfShowCounts(items, q({ hideIgnored: false })).all).toBe(7);
  });

  it('ALSO narrows to noted, ignored or not-counted games; IGNORED overrides HIDE IGNORED', () => {
    const rpg = inv.shelved.find((i) => i.title === 'Sealed RPG')!.key;
    const noted = new Set([rpg]);
    expect(titles(shelfList(items, q({ also: ['notes'], noted })))).toEqual(['Sealed RPG']);
    expect(titles(shelfList(items, q({ show: 'all', also: ['ignored'] })))).toEqual(['Hidden Strategy']);
    expect(titles(shelfList(items, q({ show: 'all', also: ['notcounted'], sort: 'name' })))).toEqual(['Sealed RPG Demo', 'Sealed RPG Soundtrack']);
    expect(shelfList(items, q({ show: 'all', also: ['notes', 'ignored'], noted }))).toHaveLength(2);
    expect(shelfAlsoCounts(items, q({ show: 'all', noted }))).toEqual([1, 1, 2]);
  });

  it('writes a phone row line: status, genre, year', () => {
    const base = { tags: ['RPG', 'Story Rich'], releaseDate: '2009-10-01', played: false, playtimeMinutes: 0, hidden: false, extra: false };
    expect(rowMeta(base)).toBe('RPG · 2009');
    expect(rowMeta({ ...base, played: true, playtimeMinutes: 720 })).toBe('PLAYED 12 H · RPG · 2009');
    expect(rowMeta({ ...base, hidden: true, tags: ['Indie', 'Action'] })).toBe('IGNORED · ACTION · 2009');
    expect(rowMeta({ ...base, extra: true, tags: ['Utilities'] })).toBe('SOFTWARE · 2009');
    expect(rowMeta({ ...base, tags: [], releaseDate: null })).toBe('');
  });
});
