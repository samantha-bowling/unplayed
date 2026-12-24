import { describe, expect, it } from 'vitest';
import { sortIntoWhyRooms } from '../lib/backlogRooms';
import { demoLibrary } from './demo';
import { buildInventory } from './inventory';

describe('demo stock', () => {
  it('leaves something waiting in every Backlog room', () => {
    const { counted } = buildInventory(demoLibrary());
    const rooms = sortIntoWhyRooms(counted.filter((i) => !i.played));
    rooms.forEach((items) => expect(items.length).toBeGreaterThanOrEqual(5));
  });
});
