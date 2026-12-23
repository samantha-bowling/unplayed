import { describe, expect, it } from 'vitest';
import { runUntil } from './steps';

describe('runUntil', () => {
  it('stops as soon as the work is done, leaving the later steps for another time', () => {
    let up = false;
    const steps = (function* () {
      yield;
      up = true;
      yield;
      yield;
    })();
    expect(runUntil(steps, () => up)).toBe(true);
    expect(steps.next().done).toBe(false);
  });

  it('gives up when the steps run out, instead of going round forever', () => {
    const steps = (function* () {
      yield;
      throw new Error('a room that broke');
    })();
    steps.next();
    expect(() => steps.next()).toThrow();
    expect(runUntil(steps, () => false)).toBe(false);
  });
});
