import { describe, expect, it } from 'vitest';
import { membersLine, pickUnowned, sectionColor, shelfHash, shelfMark, whereSaid } from './greatLibrary';
import { sampleLibrary } from '../data/library';

describe('great library', () => {
  it('writes shelf marks the way a library would', () => {
    expect(shelfMark({ section: 'RPG', bay: 6, kind: 'stack', level: 'floor', row: 9 })).toBe('RPG · Bay 6 · stack, shelf 10');
    expect(shelfMark({ section: 'Action', bay: 2, kind: 'wall', level: 'gallery', row: 0 }, false)).toBe('Bay 2 · gallery, shelf 1');
    expect(shelfMark({ section: 'Action', bay: 14, kind: 'back', level: 'floor', row: 3 })).toBe('Action · Bay 14 · back wall, shelf 4');
    expect(whereSaid({ bay: 3, kind: 'wall', level: 'gallery' })).toBe('bay 3, up on the gallery');
  });

  it('never words a count under five members, and only says "never started" when the database does', () => {
    expect(membersLine(null, false)).toBe('Fewer than five members have it.');
    expect(membersLine(3, true)).toBe('Fewer than five members have it.');
    expect(membersLine(40, false)).toBe('About 40 members have it.');
    expect(membersLine(1250, true)).toBe('About 1,250 members have it. Most never started it.');
  });

  it("offers only games you don't own, in order or shuffled", () => {
    const list = [1, 2, 3, 4, 5, 6].map((id) => ({ id }));
    const owned = (id: number) => id === 1 || id === 4;
    expect(pickUnowned(list, owned, 3, false).map((b) => b.id)).toEqual([2, 3, 5]);
    const shuffled = pickUnowned(list, owned, 3, true, () => 0.5);
    expect(shuffled).toHaveLength(3);
    expect(shuffled.some((b) => owned(b.id))).toBe(false);
    expect(pickUnowned(list, () => true, 3, false)).toEqual([]);
  });

  it('has a colour for every section and a stable hash per shelf place', () => {
    expect(sectionColor('RPG')).toMatch(/^#/);
    expect(sectionColor('Something new')).toBe(sectionColor('Miscellany'));
    expect(shelfHash(1234)).toBe(shelfHash(1234));
    expect(shelfHash(1234)).not.toBe(shelfHash(1235));
    for (let i = 0; i < 500; i++) {
      const h = shelfHash(i * 37, 2);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
    }
  });

  it('makes a sample catalogue that lines up with its own shelf plan', async () => {
    const lib = sampleLibrary(3000);
    const plan = await lib.plan();
    expect(plan.sample).toBe(true);
    expect(plan.runs.reduce((n, r) => n + r.books, 0)).toBe(plan.total);
    for (const run of plan.runs.slice(0, 40)) {
      const [first] = await lib.books(run.first, 1);
      expect(first.section).toBe(run.section);
      expect(first.name[0]).toBe(run.letter);
      expect(first.id).toBeLessThan(0); // never a real Steam id
    }
    const found = await lib.search(plan.runs[0].letter === 'A' ? 'amber' : 'brass');
    expect(found.length).toBeGreaterThan(0);
    expect((await lib.picks('popular')).every((b, i, a) => i === 0 || (a[i - 1].members ?? 0) >= (b.members ?? 0))).toBe(true);
    expect((await lib.picks('section', 'RPG')).every((b) => b.section === 'RPG')).toBe(true);
  });
});
