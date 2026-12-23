import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WHY_ROOMS } from '../lib/backlogRooms';
import { doorLeak, ROOM_SOUND, spotMix } from './roomSound';

const DIR = 'public/audio/rooms';
const loops = Object.values(ROOM_SOUND).flatMap((r) => [...(r.bed ? [r.bed] : []), ...Object.values(r.spots ?? {})]);
const files = [...loops.map((l) => l.file), ...Object.values(ROOM_SOUND).flatMap((r) => r.sometimes?.files ?? [])];

describe('room sound', () => {
  it('has a sound for every room', () => {
    expect(Object.keys(ROOM_SOUND).sort()).toEqual(WHY_ROOMS.map((r) => r.id).sort());
  });

  it('ships every file it plays, plays every file it ships, and credits them all', () => {
    const shipped = readdirSync(DIR).map((f) => f.replace('.mp3', ''));
    expect([...files].sort()).toEqual(shipped.sort());
    const credits = readFileSync('public/audio/CREDITS.txt', 'utf8');
    files.forEach((f) => {
      expect(existsSync(`${DIR}/${f}.mp3`)).toBe(true);
      expect(credits).toContain(`${f}.mp3`);
    });
  });

  it('is louder up close, and on the side the thing is on', () => {
    expect(spotMix(0, -1, 0, 3).gain).toBeGreaterThan(spotMix(0, -6, 0, 3).gain);
    expect(spotMix(0, -3, 0, 3).gain).toBeCloseTo(0.5);
    // facing yaw 0 (down -z), +x is on your right; turn round and it's on your left
    expect(spotMix(4, 0, 0, 3).pan).toBeGreaterThan(0.5);
    expect(spotMix(4, 0, Math.PI, 3).pan).toBeLessThan(-0.5);
    expect(spotMix(0, -4, 0, 3).pan).toBeCloseTo(0);
    expect(spotMix(0, 0, 0, 3)).toEqual({ gain: 1, pan: 0 });
  });

  it('gets out of an open door only a little, and not far', () => {
    expect(doorLeak(0)).toBeLessThan(0.5);
    expect(doorLeak(7)).toBe(0);
    expect(doorLeak(20)).toBe(0);
  });
});
