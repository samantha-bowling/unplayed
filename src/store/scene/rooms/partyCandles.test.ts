import { describe, expect, it } from 'vitest';
import { steamBirthday } from './partyCandles';

const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12);
const since = (y: number, m: number, d: number) => at(y, m, d).toISOString();

describe('the cake for your Steam account', () => {
  it('has a candle for each whole year', () => {
    expect(steamBirthday(since(2009, 6, 10), at(2026, 6, 9)).candles).toBe(16);
    expect(steamBirthday(since(2009, 6, 10), at(2026, 6, 11)).candles).toBe(17);
    expect(steamBirthday(since(2003, 9, 12), at(2026, 12, 23)).candles).toBe(23);
  });

  it('adds one on the day, and Bob notices', () => {
    const b = steamBirthday(since(2009, 6, 10), at(2026, 6, 10));
    expect(b.candles).toBe(17);
    expect(b.line).toContain('TODAY');
  });

  it('has one candle in the first year, and says "1 candle" at one', () => {
    expect(steamBirthday(since(2026, 11, 1), at(2026, 12, 23)).candles).toBe(1);
    expect(steamBirthday(since(2025, 11, 1), at(2026, 12, 23)).line).toMatch(/^1 candle!/);
  });

  it("is a plain birthday cake when the account's age isn't known", () => {
    [null, 'nonsense', since(2030, 1, 1)].forEach((s) => expect(steamBirthday(s, at(2026, 12, 23))).toEqual({ candles: 9, line: null }));
  });
});
