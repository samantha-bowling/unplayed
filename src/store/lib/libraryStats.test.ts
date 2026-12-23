import { describe, expect, it } from 'vitest';
import type { StoreItem } from '../data/inventory';
import { gamesPerTopping, pizzaSliceLines, toppingCount, toppingFor, type PizzaSlice } from './libraryStats';

const slice = (sealed: number, played = 0, over: Partial<PizzaSlice> = {}): PizzaSlice => ({ genre: 'RPG', color: 0xff3c38, arc: 1, sealed, played, oldest: null, ...over });

describe('pizza toppings', () => {
  it('is one per sealed game until they stop fitting, then a round number of games each', () => {
    expect(gamesPerTopping([])).toBe(1);
    expect(gamesPerTopping([slice(40), slice(32)])).toBe(1);
    expect(gamesPerTopping([slice(40), slice(33)])).toBe(2);
    expect(gamesPerTopping([slice(1440)])).toBe(20);
    expect(gamesPerTopping([slice(6000)])).toBe(100);
  });

  it('never leaves a slice with sealed games bare, or tops an eaten one', () => {
    expect(toppingCount(slice(3), 50)).toBe(1);
    expect(toppingCount(slice(0, 12), 1)).toBe(0);
    expect(toppingCount(slice(12), 1)).toBe(12);
  });

  it('has something for a genre nobody planned for', () => {
    expect(toppingFor('RPG').name).toBe('pepperoni');
    expect(toppingFor('Other').kind).toBe('mystery');
    expect(toppingFor('Spreadsheets').kind).toBe('mystery');
  });
});

describe('pizza slice lines', () => {
  const oldest = { title: 'Half-Life 2', releaseDate: '2004-11-16' } as StoreItem;
  it('alternates the oldest game with the topping', () => {
    const sl = slice(5, 2, { oldest });
    expect(pizzaSliceLines(sl)).toEqual(['(intercom) RPG: 5 sealed. 2 already eaten.', "(intercom) Oldest slice: Half-Life 2 (2004). Still warm. It isn't."]);
    expect(pizzaSliceLines(sl, 1)[1]).toContain('Pepperoni');
  });
  it('knows when it is all eaten', () => {
    expect(pizzaSliceLines(slice(0, 4), 1)[1]).toBe("(intercom) It's mostly crust.");
  });
});
