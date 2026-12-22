import { describe, expect, it } from 'vitest';
import { WHY_ROOMS } from './backlogRooms';
import { BOB_WELCOME_BACK, bobRoomLines } from './bobLines';

describe('Bob in the Backlog', () => {
  const all = WHY_ROOMS.map((r) => bobRoomLines(r.id, 'Portal'));
  it('has something of its own to say in every room', () => {
    const own = all.map((ls) => ls.slice(0, -2));
    own.forEach((ls) => expect(ls.length).toBeGreaterThanOrEqual(5));
    const flat = own.flat();
    expect(new Set(flat).size).toBe(flat.length);
  });
  it('stays upbeat, and fits the speech bubble', () => {
    [...all.flat(), ...BOB_WELCOME_BACK].forEach((l) => {
      expect(l).toMatch(/!/);
      expect(l.length).toBeLessThanOrEqual(110);
    });
  });
  it('names your oldest sealed game when there is one', () => {
    expect(bobRoomLines('big', 'Portal').join(' ')).toContain('opening Portal!');
    expect(bobRoomLines('big').join(' ')).toContain('opening one!');
  });
});
