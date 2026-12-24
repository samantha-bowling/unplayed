import { describe, expect, it } from 'vitest';
import { createChatter, owed, QUIET, REPEAT } from './chatter';

describe('chatter', () => {
  const at = () => {
    let now = 0;
    return { would: createChatter(() => now), wait: (s: number) => (now += s) };
  };

  it('answers the first click on a thing and lets the next few go', () => {
    const { would, wait } = at();
    expect(would('Mop', ['a'])).toBe(true);
    expect(would('Mop', ['a'])).toBe(false);
    expect(would('Mop', ['b'])).toBe(false);
    expect(would('Sink', ['a'])).toBe(true); // something else is something else
    wait(QUIET + 1);
    expect(would('Mop', ['a'])).toBe(false); // not the same words again yet
    expect(would('Mop', ['b'])).toBe(true);
    wait(REPEAT + 1);
    expect(would('Mop', ['a'])).toBe(true);
  });

  it('always says what it owes you, and never says nothing', () => {
    const { would } = at();
    const last = owed(['That was the last one.']);
    expect(would('Paper towels', ['Hi.'])).toBe(true);
    expect(would('Paper towels', last)).toBe(true);
    expect(would('Paper towels', last)).toBe(true);
    expect(would('Paper towels', [])).toBe(false);
  });
});
