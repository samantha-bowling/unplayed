import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withPatience } from './patience';

describe('waiting for the database', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('hands over the answer, and passes on a failure', async () => {
    await expect(withPatience(Promise.resolve(3), 1000)).resolves.toBe(3);
    await expect(withPatience(Promise.reject(new Error('no')), 1000)).rejects.toThrow('no');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives up in the end', async () => {
    const waiting = expect(withPatience(new Promise(() => {}), 1000)).rejects.toThrow('slow');
    await vi.advanceTimersByTimeAsync(1000);
    await waiting;
  });
});
