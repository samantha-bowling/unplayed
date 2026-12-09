import { afterEach, describe, expect, it } from 'vitest';
import { cloudinessOn, libraryNow, moonPhase, setLibraryClock, skyAt, skyColours, southern } from './librarySky';

// local dates, in whatever zone the tests run in; the hemisphere is pinned (N = north, S = south)
const N = false;
const S = true;
const at = (y: number, m: number, d: number, h: number, min = 0) => new Date(y, m - 1, d, h, min);

describe('skyAt', () => {
  it('puts the sun high at midday in summer and low in winter', () => {
    const june = skyAt(at(2027, 6, 21, 13), N);
    const dec = skyAt(at(2026, 12, 21, 12), N);
    expect(june.elev).toBeGreaterThan(dec.elev + 30);
    expect(dec.elev).toBeGreaterThan(15);
  });

  it('has the sun below the horizon at midnight and up mid-morning', () => {
    expect(skyAt(at(2026, 12, 9, 0, 30), N).elev).toBeLessThan(-20);
    expect(skyAt(at(2026, 12, 9, 10), N).elev).toBeGreaterThan(5);
  });

  it('rises in the east and sets in the west', () => {
    expect(skyAt(at(2027, 3, 20, 8), N).east).toBeGreaterThan(0.5);
    expect(skyAt(at(2027, 3, 20, 17), N).east).toBeLessThan(-0.5);
  });

  it('weights the year smoothly, and flips it in the southern hemisphere', () => {
    // after the solstice, so it's winter (north) and summer (south) by name as well as by weight
    const d = at(2026, 12, 28, 12);
    const north = skyAt(d, N);
    expect(north.weights.winter).toBeGreaterThan(0.9);
    expect(north.weights.summer).toBe(0);
    const south = skyAt(d, S);
    expect(south.weights.summer).toBeGreaterThan(0.9);
    expect(south.season).toBe('summer');
  });

  it('changes the clouds from day to day but not within a day', () => {
    const a = skyAt(at(2026, 12, 9, 9), N);
    const b = skyAt(at(2026, 12, 9, 18), N);
    expect(a.day).toBe(b.day);
    const days = Array.from({ length: 30 }, (_, i) => cloudinessOn(a.day + i));
    expect(new Set(days.map((x) => x.toFixed(3))).size).toBeGreaterThan(20);
    days.forEach((c) => {
      expect(c).toBeGreaterThanOrEqual(0.15);
      expect(c).toBeLessThanOrEqual(0.7);
    });
  });
});

describe('southern', () => {
  it('reads the hemisphere from a zone when the clock keeps no summer time', () => {
    const d = new Date(2026, 11, 9);
    const noDst = new Date(2026, 0, 1).getTimezoneOffset() === new Date(2026, 6, 1).getTimezoneOffset();
    if (noDst) {
      expect(southern(d, 'Australia/Brisbane')).toBe(true);
      expect(southern(d, 'Asia/Tokyo')).toBe(false);
    } else expect(southern(d, 'UTC')).toBe(new Date(2026, 0, 1).getTimezoneOffset() < new Date(2026, 6, 1).getTimezoneOffset());
  });
});

describe('moonPhase', () => {
  it('knows a full moon and a new moon', () => {
    // 2026-12-24 01:28 UTC full; 2026-12-09 00:52 UTC new
    expect(Math.abs(moonPhase(new Date(Date.UTC(2026, 11, 24, 1, 28))) - 0.5)).toBeLessThan(0.03);
    const n = moonPhase(new Date(Date.UTC(2026, 11, 9, 0, 52)));
    expect(Math.min(n, 1 - n)).toBeLessThan(0.03);
  });
});

describe('skyColours', () => {
  it('is dark at night with stars, and bright with none by day', () => {
    const night = skyColours(skyAt(at(2026, 12, 9, 23), N), 0.3);
    const day = skyColours(skyAt(at(2026, 12, 9, 12), N), 0.3);
    const lum = (c: number[]) => c[0] + c[1] + c[2];
    expect(night.stars).toBeGreaterThan(0.9);
    expect(day.stars).toBe(0);
    expect(lum(day.zenith)).toBeGreaterThan(lum(night.zenith) * 3);
  });

  it('gives winter more cloud than summer for the same day weather', () => {
    const w = skyColours(skyAt(at(2026, 12, 21, 12), N), 0.3);
    const s = skyColours(skyAt(at(2027, 6, 21, 12), N), 0.3);
    expect(w.cover).toBeGreaterThan(s.cover);
  });
});

describe('the library clock', () => {
  afterEach(() => setLibraryClock(null));
  it('can be swapped and put back', () => {
    const fixed = at(2027, 1, 1, 9);
    setLibraryClock(() => fixed);
    expect(libraryNow()).toBe(fixed);
    setLibraryClock(null);
    expect(Math.abs(libraryNow().getTime() - Date.now())).toBeLessThan(1000);
  });
});
