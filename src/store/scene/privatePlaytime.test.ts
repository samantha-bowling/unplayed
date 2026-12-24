import { afterEach, describe, expect, it, vi } from 'vitest';
import { row } from '@/test/library-rows';
import { buildInventory, openBox } from '../data/inventory';
import { heightMarks } from '../lib/libraryStats';
import { buildHall } from './hall';

// no models here: the code-built stand-ins carry the words
vi.mock('../engine/props', async (real) => ({ ...(await real<object>()), loadProp: async () => null }));

/** What a visitor is sent when the owner keeps playtime private: 30 for played, 0 for sealed, no dates. */
const sent = () => [row('Big One', { playtime_minutes: 30, dust_score: 0 }), row('Little One', { playtime_minutes: 30, dust_score: 0 }), row('Sealed One')];

/** Every word the back of house draws. */
const words = (inventory: ReturnType<typeof buildInventory>) => {
  const said: string[] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (t, k) => {
      if (k === 'fillText') return (s: string) => said.push(s);
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'getImageData' || k === 'createImageData') return () => ({ data: new Uint8ClampedArray(4 * 512 * 512) });
      if (typeof k === 'string' && k.startsWith('create')) return () => ({ addColorStop: () => undefined });
      return k in t ? t[k as string] : () => undefined;
    },
    set: (t, k, v) => ((t[k as string] = v), true),
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(g as never);
  buildHall({ inventory, reduce: true });
  return said.join('|');
};

describe('a visit to a member who keeps playtime private', () => {
  afterEach(() => void vi.restoreAllMocks());

  it('has no open-box games and no height marks: the minutes are stand-ins', () => {
    const inv = buildInventory(sent(), { playtimeHidden: true });
    expect(inv).toMatchObject({ total: 3, playedCount: 2, playtimeHidden: true });
    expect(openBox(inv)).toEqual([]);
    expect(heightMarks(inv)).toEqual([]);
  });

  it('the back of house says private, not nobody and not an hour', () => {
    const said = words(buildInventory(sent(), { playtimeHidden: true }));
    expect(said).toContain('NAME WITHHELD');
    expect(said).toContain('PRIVATE.');
    expect(said).not.toMatch(/NOBODY|VACANT|\d+ HOURS|\dH 4EVA|ANYTHING|\(EST/);
    expect(said).toContain('CLEAN SCORE --');
  });

  it('your own store still shows your hours', () => {
    const said = words(buildInventory([row('Big One', { playtime_minutes: 60000, last_played_date: '2026-12-20T12:00:00Z' })]));
    expect(said).toContain('1000 HOURS');
  });
});

describe('the safety board', () => {
  afterEach(() => void vi.restoreAllMocks());
  it('skips demos, like the time clock beside it', () => {
    const ago = (d: number) => new Date(Date.now() - d * 864e5 - 6e4).toISOString();
    const said = words(buildInventory([row('Real Game', { playtime_minutes: 600, last_played_date: ago(52) }), row('Thing Demo', { playtime_minutes: 50, last_played_date: ago(1) })]));
    // the board draws a digit at a time
    expect(said).toContain('0|5|2');
    expect(said).not.toContain('0|0|1');
  });
});
