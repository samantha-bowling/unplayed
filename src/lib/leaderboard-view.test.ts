import { describe, expect, it } from 'vitest';
import { boardFrom, moveCell, playerName, snapshotDay, snapshotTime } from './leaderboard-view';

describe('leaderboard view', () => {
  it('picks the board from the url', () => {
    expect(boardFrom('clean')).toBe('clean');
    expect(boardFrom('dust')).toBe('dust');
    expect(boardFrom(null)).toBe('dust');
    expect(boardFrom('nonsense')).toBe('dust');
  });

  it('since yesterday: up, down, same, new', () => {
    expect(moveCell(2, 5)).toEqual({ text: '▲ 2', tone: 'up' });
    expect(moveCell(-3, 1)).toEqual({ text: '▼ 3', tone: 'down' });
    expect(moveCell(0, 4)).toEqual({ text: '—', tone: 'same' });
    expect(moveCell(null, null)).toEqual({ text: 'NEW', tone: 'new' });
    expect(moveCell(null, 4)).toEqual({ text: '—', tone: 'same' });
  });

  it('the snapshot lands at 4 PM Pacific in winter and 5 PM in summer', () => {
    expect(snapshotTime(new Date('2026-12-06T20:00:00Z'), 'America/Los_Angeles')).toBe('4 PM PST');
    expect(snapshotTime(new Date('2026-07-06T20:00:00Z'), 'America/Los_Angeles')).toBe('5 PM PDT');
    expect(snapshotTime(new Date('2026-12-06T20:00:00Z'), 'UTC')).toBe('12 AM UTC');
  });

  it('formats the snapshot day', () => {
    expect(snapshotDay('2026-12-06')).toBe('DEC 6');
    expect(snapshotDay('2026-01-31T00:00:00+00:00')).toBe('JAN 31');
    expect(snapshotDay(null)).toBeNull();
    expect(snapshotDay('soon')).toBeNull();
  });

  it('anonymous players stay anonymous', () => {
    expect(playerName({ username: 'sam_v', is_anonymous: true })).toBe('ANONYMOUS PLAYER');
    expect(playerName({ username: 'sam_v', is_anonymous: false })).toBe('SAM_V');
    expect(playerName({ username: null, is_anonymous: false })).toBe('UNKNOWN PLAYER');
  });
});
