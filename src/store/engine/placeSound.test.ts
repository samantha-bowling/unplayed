import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WHY_ROOMS } from '../lib/backlogRooms';
import { CLICK_SOUND, clickSound, createStepper, PLACE_SOUND, ROOM_SURFACE, stride, SURFACES } from './placeSound';

const shipped = (dir: string) => readdirSync(`public/audio/${dir}`).map((f) => f.replace('.mp3', ''));

describe('place sound', () => {
  it('ships and credits every file it plays', () => {
    const credits = readFileSync('public/audio/CREDITS.txt', 'utf8');
    expect([...new Set(Object.values(PLACE_SOUND).map((p) => p.file))].sort()).toEqual(shipped('places').sort());
    const fx = shipped('fx');
    [...SURFACES.map((s) => `step-${s}`), ...Object.values(CLICK_SOUND)].forEach((f) => expect(fx).toContain(f));
    [...shipped('places'), ...fx].forEach((f) => expect(credits).toContain(`${f}.mp3`));
  });

  it('knows what every Backlog room is floored with, and that every dust jar is a jar', () => {
    expect(Object.keys(ROOM_SURFACE).sort()).toEqual(WHY_ROOMS.map((r) => r.id).sort());
    expect(clickSound('Dust jar: price')).toBe('jar');
    expect(clickSound('Graffiti')).toBeUndefined();
  });

  it('steps at a walking pace, not into a wall, and not across a blink', () => {
    const run = (perFrame: number, secs: number) => {
      let n = 0;
      const step = createStepper(() => n++);
      for (let i = 0; i < secs * 60; i++) step(perFrame, 'wood', 1 / 60);
      return n;
    };
    const walk = 2.4;
    expect(run(walk / 60, 10)).toBeGreaterThan(18);
    expect(run(walk / 60, 10)).toBeLessThan(28);
    expect(stride(walk * 1.6)).toBeGreaterThan(stride(walk));
    expect(run(0, 10)).toBe(0);
    expect(run(30, 1)).toBe(0);
  });
});
