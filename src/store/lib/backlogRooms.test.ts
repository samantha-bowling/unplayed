import { describe, expect, it } from 'vitest';
import type { StoreItem } from '../data/inventory';
import { pedestalPick, sortIntoWhyRooms, topMoodOf, whyRoomOf, WHY_ROOMS, yearAisles } from './backlogRooms';

const item = (over: Partial<StoreItem>): StoreItem =>
  ({ title: 'x', tags: [], genres: [], playtimeMinutes: 0, priceCents: 1999, metacritic: null, dustScore: 40, releaseDate: '2020-01-01', ...over }) as StoreItem;

describe('why it is waiting', () => {
  it('sorts by the first rule that matches', () => {
    expect(whyRoomOf(item({ playtimeMinutes: 12, priceCents: 0, tags: ['Co-op'] }))).toBe('tried');
    expect(whyRoomOf(item({ priceCents: 0, tags: ['Co-op'] }))).toBe('free');
    expect(whyRoomOf(item({ tags: ['Co-op', 'Open World'] }))).toBe('friends');
    expect(whyRoomOf(item({ tags: ['Open World', 'RPG'], priceCents: 499 }))).toBe('big');
    expect(whyRoomOf(item({ tags: ['Puzzle'], priceCents: 499 }))).toBe('bin');
    expect(whyRoomOf(item({ tags: ['Puzzle'], priceCents: 1000 }))).toBe('mood');
  });

  it('an unknown price is not free and not a bargain, unless the game is Free to Play', () => {
    expect(whyRoomOf(item({ priceCents: null }))).toBe('mood');
    expect(whyRoomOf(item({ priceCents: null, tags: ['Free to Play', 'Shooter'] }))).toBe('free');
    expect(whyRoomOf(item({ priceCents: null, genres: ['Free To Play'] }))).toBe('free');
  });

  it('puts every game in exactly one room, in wedge order', () => {
    const games = [item({ playtimeMinutes: 5 }), item({ priceCents: 0 }), item({ tags: ['Puzzle'], priceCents: 299 }), item({})];
    const rooms = sortIntoWhyRooms(games);
    expect(rooms).toHaveLength(WHY_ROOMS.length);
    expect(rooms.flat()).toHaveLength(games.length);
    expect(rooms.map((r) => r.length)).toEqual([1, 1, 1, 0, 0, 1]);
  });
});

describe('the room furniture', () => {
  it('top mood is the one most games fit', () => {
    expect(topMoodOf([item({ tags: ['Horror'] }), item({ tags: ['Horror', 'Puzzle'] }), item({ tags: ['Puzzle'] }), item({ tags: ['Psychological Horror'] })])).toBe('spooky');
    expect(topMoodOf([item({ tags: [] })])).toBeNull();
  });

  it('the pedestal follows the room', () => {
    const a = item({ title: 'a', playtimeMinutes: 4, metacritic: 90 });
    const b = item({ title: 'b', playtimeMinutes: 27 });
    expect(pedestalPick('tried', [a, b])?.title).toBe('b');
    expect(pedestalPick('bin', [b, a])?.title).toBe('a');
    expect(pedestalPick('friends', [item({ title: 'solo', tags: ['Multiplayer'] }), item({ title: 'couch', tags: ['Local Co-op', 'Online Co-op'] })])?.title).toBe('couch');
    expect(pedestalPick('big', [item({ title: 'new', dustScore: 20 }), item({ title: 'old', dustScore: 70 })])?.title).toBe('old');
    expect(pedestalPick('free', [])).toBeNull();
  });

  it('shelves five release years to an aisle, newest first, undated last', () => {
    const aisles = yearAisles([item({ releaseDate: '2026-02-01' }), item({ releaseDate: '2025-05-01' }), item({ releaseDate: '2013-01-01' }), item({ releaseDate: '2011-01-01' }), item({ releaseDate: null })]);
    expect(aisles.map((a) => a.label)).toEqual(['2025–26', '2010–13', 'UNDATED']);
    expect(aisles[1].items.map((i) => i.releaseDate)).toEqual(['2013-01-01', '2011-01-01']);
  });
});
