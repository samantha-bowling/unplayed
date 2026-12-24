import { describe, expect, it } from 'vitest';
import type { WormSegment } from './libraryStats';
import { wormPart, wormTour } from './wormTalk';

const seg = (genre: string, games: number, sealed: number, hours = 0): WormSegment => ({ genre, color: 0, games, sealed, hours, r: 0.1 });
const parts = [seg('RPG', 40, 10, 900), seg('Puzzle', 90, 60, 12), seg('Horror', 30, 29, 1), seg('Cozy', 1, 1)];

describe('the inchworm on himself', () => {
  it('names his head, his longest part, his dustiest and his back end, each once', () => {
    const tour = wormTour(parts);
    expect(tour.map((l) => l.part)).toEqual([null, 0, 1, 2, 3, null]);
    expect(tour[1].text).toContain('900 hours');
    expect(tour[2].text).toContain('longest part is Puzzle. 90 games.');
    expect(tour[4].text).toContain('Cozy. 1 game.');
  });
  it('never gives hours for a member who hides them', () => {
    const all = [...wormTour(parts, true), ...parts.flatMap((_, i) => [...wormPart(parts, i, 0, true), ...wormPart(parts, i, 1, true)])];
    expect(all.map((l) => l.text).join(' ')).not.toMatch(/hour/);
  });
  it('can be all one genre', () => {
    expect(wormTour([parts[0]]).map((l) => l.part)).toEqual([null, 0, null]);
  });
  it('has something to say about any part', () => {
    expect(wormPart(parts, 3)[0].text).toBe('My back end is Cozy. 1 game. Still sealed.');
    expect(wormPart(parts, 1, 1)[1].text).toContain('12 hours');
    expect(wormPart([seg('Spreadsheets', 2, 0)], 0)[0].text).toBe('My head is Spreadsheets. 2 games. All opened. It tickles.');
  });
});
