import { describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { row } from '@/test/library-rows';
import { listenRate, pickLines, pickVerdict } from './pick-history';

const now = new Date('2026-12-07T20:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

describe('pick history', () => {
  it('PLAYED when the playtime grew since the pick', () => {
    expect(pickVerdict({ game_id: 1, picked_at: daysAgo(5), minutes_at_pick: 30 }, 150, now)).toEqual({ kind: 'played', minutes: 120 });
  });

  it('STILL SEALED under 3 days, IGNORED after', () => {
    expect(pickVerdict({ game_id: 1, picked_at: daysAgo(1), minutes_at_pick: 0 }, 0, now).kind).toBe('sealed');
    expect(pickVerdict({ game_id: 1, picked_at: daysAgo(4), minutes_at_pick: 45 }, 45, now).kind).toBe('ignored');
  });

  it('old picks without a saved playtime go by the total', () => {
    expect(pickVerdict({ game_id: 1, picked_at: daysAgo(400), minutes_at_pick: null }, 90, now)).toEqual({ kind: 'played', minutes: 90 });
    expect(pickVerdict({ game_id: 1, picked_at: daysAgo(400), minutes_at_pick: null }, 0, now).kind).toBe('ignored');
  });

  it('lists newest first, skips games no longer owned, and counts how often you listened', () => {
    const inv = buildInventory([row('Alpha', { playtime_minutes: 60 }), row('Beta')]);
    const [a, b] = inv.shelved;
    const lines = pickLines(
      [
        { game_id: b.appId, picked_at: daysAgo(10), minutes_at_pick: 0 },
        { game_id: a.appId, picked_at: daysAgo(2), minutes_at_pick: 0 },
        { game_id: 999999, picked_at: daysAgo(1), minutes_at_pick: 0 },
      ],
      inv.shelved,
      now,
    );
    expect(lines.map((l) => [l.item.title, l.verdict.kind])).toEqual([
      ['Alpha', 'played'],
      ['Beta', 'ignored'],
    ]);
    expect(listenRate(lines)).toEqual({ listened: 1, judged: 2 });
  });
});
