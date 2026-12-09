import { describe, expect, it } from 'vitest';
import { FOUND_SKIES, parseFound, withFound } from './foundStars';

describe('foundStars', () => {
  it('reads only string genres from a well-formed record', () => {
    expect(parseFound(JSON.stringify({ own: ['RPG', 3, null, 'Puzzle'], bad: 'x' }))).toEqual({ own: ['RPG', 'Puzzle'] });
  });

  it('treats junk as nothing found', () => {
    expect(parseFound(null)).toEqual({});
    expect(parseFound('{not json')).toEqual({});
    expect(parseFound('[1,2]')).toEqual({});
    expect(parseFound('"own"')).toEqual({});
  });

  it('adds a find once and keeps skies apart', () => {
    let all = withFound({}, 'own', 'RPG');
    all = withFound(all, 'own', 'RPG');
    all = withFound(all, 'visit:rosa', 'Horror');
    expect(all).toEqual({ own: ['RPG'], 'visit:rosa': ['Horror'] });
  });

  it('forgets the least recently used sky past the cap', () => {
    let all = {};
    for (let i = 0; i <= FOUND_SKIES; i++) all = withFound(all, `visit:${i}`, 'RPG');
    expect(Object.keys(all)).toHaveLength(FOUND_SKIES);
    expect(all).not.toHaveProperty('visit:0');
    all = withFound(all, 'visit:1', 'Puzzle'); // used again: now the most recent
    all = withFound(all, 'visit:new', 'RPG');
    expect(all).toHaveProperty('visit:1');
    expect(all).not.toHaveProperty('visit:2');
  });
});
