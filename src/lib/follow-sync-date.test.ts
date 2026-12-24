import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryObserver } from '@tanstack/react-query';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { followSyncDate } from './follow-sync-date';

const OLD = '2026-12-08T10:00:00Z';
const NEW = '2026-12-24T00:40:00Z';

describe('followSyncDate', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** A profile on screen whose sync date changes on the server after `savedAfter` reloads. */
  async function setup(savedAfter: number) {
    const client = new QueryClient();
    let reloads = -1; // the first load isn't a reload
    const queryFn = vi.fn(async () => ({ last_sync: ++reloads >= savedAfter ? NEW : OLD }));
    const stop = new QueryObserver(client, { queryKey: ['profile', 'u1'], queryFn }).subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    return { client, queryFn, invalidate, stop };
  }

  it('keeps looking until the server has saved the new date, then refreshes the library', async () => {
    const { client, queryFn, invalidate, stop } = await setup(3);
    const done = followSyncDate(client, 'u1');
    await vi.advanceTimersByTimeAsync(1_000);
    expect(client.getQueryData(['profile', 'u1'])).toEqual({ last_sync: OLD });
    expect(invalidate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    await done;
    expect(client.getQueryData(['profile', 'u1'])).toEqual({ last_sync: NEW });
    expect(queryFn).toHaveBeenCalledTimes(4);
    expect(invalidate).toHaveBeenCalled();
    stop();
  });

  it('gives up after about a minute', async () => {
    const { client, queryFn, invalidate, stop } = await setup(Infinity);
    const done = followSyncDate(client, 'u1');
    await vi.advanceTimersByTimeAsync(60_000);
    await done;
    expect(queryFn).toHaveBeenCalledTimes(7);
    expect(invalidate).not.toHaveBeenCalled();
    stop();
  });
});
