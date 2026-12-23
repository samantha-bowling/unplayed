import { describe, expect, it } from 'vitest';
import type { StoreItem } from '../data/inventory';
import { seatRing } from './orrery';

const game = (i: number) => ({ title: `Game ${i}`, played: i % 4 === 0, playtimeMinutes: i % 4 === 0 ? (i * 977) % 60000 : 0 }) as StoreItem;

describe('the orrery seats every game without a pile-up', () => {
  for (const n of [1, 12, 90, 400, 2500, 9000])
    it(`${n} games on one hoop`, () => {
      const items = Array.from({ length: n }, (_, i) => game(i));
      const R = 1.28; // the tightest hoop
      const half = 0.2;
      const spots = seatRing(items, R, half);
      expect(new Set(spots.map((s) => s.item)).size).toBe(n);
      // planets don't touch each other, all the way round
      const p = spots.filter((s) => s.planet).sort((a, b) => a.a - b.a);
      p.forEach((s, i) => {
        if (p.length < 2) return;
        const next = p[(i + 1) % p.length];
        const da = (next.a - s.a + Math.PI * 2) % (Math.PI * 2);
        expect(da * R).toBeGreaterThan(s.size + next.size);
      });
      // and nothing reaches into the next hoop's shell
      spots.forEach((s) => expect(Math.abs(s.r - R)).toBeLessThanOrEqual(half + 1e-6));
      // stones in one lane keep clear of each other
      const lanes = new Map<string, number>();
      const gems = spots.filter((s) => !s.planet);
      gems.forEach((s) => lanes.set(`${s.r}:${s.z}`, (lanes.get(`${s.r}:${s.z}`) ?? 0) + 1));
      const most = Math.max(0, ...gems.map((s) => s.size));
      lanes.forEach((m, k) => expect((Math.PI * 2 * Number(k.split(':')[0])) / m).toBeGreaterThan(most * 2));
    });
});
