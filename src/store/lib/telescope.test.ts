import { describe, expect, it } from 'vitest';
import type { Inventory, StoreItem } from '../data/inventory';
import { FIGURES, KITE, SKY, figureFor, telescopeSky } from './telescope';

let id = 1;
const item = (over: Partial<StoreItem>): StoreItem =>
  ({ appId: id++, title: `Game ${id}`, genre: 'RPG', played: false, playtimeMinutes: 0, extra: false, ...over }) as StoreItem;
const inv = (aisles: Array<[string, StoreItem[]]>): Inventory =>
  ({ aisles: aisles.map(([genre, items], i) => ({ genre, color: 0x100000 * (i + 1), items })) }) as unknown as Inventory;
const small = { field: 40, dust: 40 };

const library = () =>
  inv([
    ['RPG', [item({ played: true, playtimeMinutes: 900 }), item({ played: true, playtimeMinutes: 30 }), item({}), item({})]],
    ['Roguelikes', Array.from({ length: 20 }, (_, k) => item({ genre: 'Roguelikes', played: k < 5, playtimeMinutes: k < 5 ? 60 * (k + 1) : 0 }))],
    ['Puzzle', [item({ genre: 'Puzzle' })]],
    ['Dating Sims', [item({ genre: 'Dating Sims', played: true, playtimeMinutes: 10 })]],
  ]);

describe('the telescope sky', () => {
  it('has every figure drawable: each line joins two of its points', () => {
    [...Object.values(FIGURES), KITE].forEach((f) => {
      f.e.forEach(([i, j]) => {
        expect(f.p[i]).toBeDefined();
        expect(f.p[j]).toBeDefined();
      });
    });
  });

  it('makes one constellation per genre with games, and one star per game', () => {
    const lib = library();
    const sky = telescopeSky(lib, small);
    expect(sky.cons.map((c) => c.genre)).toEqual(['RPG', 'Roguelikes', 'Puzzle', 'Dating Sims']);
    const games = lib.aisles.flatMap((a) => a.items);
    expect(sky.stars).toHaveLength(games.length);
    expect(new Set(sky.stars.map((s) => s.item.appId)).size).toBe(games.length);
  });

  it('leaves out extras and empty genres', () => {
    const sky = telescopeSky(inv([['RPG', [item({}), item({ extra: true })]], ['Puzzle', [item({ extra: true })]]]), small);
    expect(sky.cons.map((c) => c.genre)).toEqual(['RPG']);
    expect(sky.stars).toHaveLength(1);
  });

  it('puts the most-played games on the figure, brightest first', () => {
    const sky = telescopeSky(library(), small);
    const rogue = sky.cons.find((c) => c.genre === 'Roguelikes')!;
    expect(rogue.verts[0].star!.item.playtimeMinutes).toBe(300);
    expect(rogue.verts.every((v) => v.star)).toBe(true);
    expect(rogue.lit).toBe(5);
    // a genre with fewer games than points leaves the rest of its points empty
    const puzzle = sky.cons.find((c) => c.genre === 'Puzzle')!;
    expect(puzzle.verts.filter((v) => v.star)).toHaveLength(1);
  });

  it('gives a genre without a figure the Kite', () => {
    expect(figureFor('Dating Sims')).toBe(KITE);
    expect(telescopeSky(library(), small).cons.find((c) => c.genre === 'Dating Sims')!.fig.name).toBe('MILVUS');
  });

  it('keeps constellations inside the sky and apart from each other', () => {
    const sky = telescopeSky(library(), small);
    sky.cons.forEach((c, i) => {
      expect(Math.abs(c.x)).toBeLessThan(SKY.x);
      expect(Math.abs(c.y)).toBeLessThan(SKY.y);
      sky.cons.slice(i + 1).forEach((d) => expect(Math.hypot(c.x - d.x, c.y - d.y)).toBeGreaterThan(0.5));
    });
  });

  it('is the same sky every time for the same library', () => {
    const a = telescopeSky(library(), small);
    id = 1;
    const b = telescopeSky(library(), small);
    id = 1;
    const c = telescopeSky(library(), small);
    expect(b.cons.map((k) => [k.x, k.y])).toEqual(c.cons.map((k) => [k.x, k.y]));
    expect(a.stars.length).toBe(b.stars.length);
  });

  it('copes with an empty library', () => {
    const sky = telescopeSky(inv([]), small);
    expect(sky.cons).toEqual([]);
    expect(sky.stars).toEqual([]);
    expect(sky.field).toHaveLength(40);
  });

  it('never makes a NaN', () => {
    const sky = telescopeSky(library(), small);
    sky.stars.forEach((s) => [s.x, s.y, s.bright].forEach((v) => expect(Number.isFinite(v)).toBe(true)));
  });
});
