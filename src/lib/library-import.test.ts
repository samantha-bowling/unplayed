import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// user_games row counts, in order, for each count() the import makes
const counts: number[] = [];
let lastCount = 0;
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: async () => {
          if (counts.length) lastCount = counts.shift()!;
          return { count: lastCount, error: null };
        },
      }),
    }),
  },
}));
const reply = vi.fn();
vi.mock('@/utils/supabase-functions', () => ({ callSupabaseFunction: (...a: unknown[]) => reply(...a) }));

const load = async () => {
  vi.resetModules();
  return import('./library-import');
};
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('library import', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    counts.length = 0;
    lastCount = 0;
    reply.mockReset();
    window.localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it('counts rows until the new games are in', async () => {
    const m = await load();
    counts.push(0, 0, 120, 300); // before, then three polls
    reply.mockResolvedValue({ totalGames: 300, newGamesFound: 300, processing: 'background' });
    await m.startImport({ userId: 'u', steamId: 's' });
    expect(m.getImportState()).toMatchObject({ phase: 'running', total: 300, before: 0 });
    await vi.advanceTimersByTimeAsync(2000);
    await vi.advanceTimersByTimeAsync(2000);
    expect(m.getImportState()).toMatchObject({ phase: 'running', shelved: 120 });
    await vi.advanceTimersByTimeAsync(2000);
    await flush();
    expect(m.getImportState()).toMatchObject({ phase: 'done', shelved: 300 });
    expect(window.localStorage.getItem('unplayed:import:u')).toBeNull();
  });

  it('a sync waits only for the new games', async () => {
    const m = await load();
    counts.push(97, 99);
    reply.mockResolvedValue({ totalGames: 99, newGamesFound: 2, processing: 'background' });
    await m.startImport({ userId: 'u', steamId: 's', quiet: true });
    expect(m.getImportState()).toMatchObject({ total: 99, before: 97, quiet: true });
    await vi.advanceTimersByTimeAsync(2000);
    await flush();
    expect(m.getImportState()).toMatchObject({ phase: 'done', shelved: 99 });
  });

  it('nothing new: done at once', async () => {
    const m = await load();
    counts.push(97, 97);
    reply.mockResolvedValue({ totalGames: 97, newGamesFound: 0, processing: 'background' });
    await m.startImport({ userId: 'u', steamId: 's' });
    expect(m.getImportState().phase).toBe('done');
  });

  it('an empty or private library is the empty boxes', async () => {
    const m = await load();
    reply.mockResolvedValue({ success: true, warning: 'No games found in Steam library.', total: 0 });
    await m.startImport({ userId: 'u', steamId: 's' });
    expect(m.getImportState().phase).toBe('empty');
    const m2 = await load();
    reply.mockRejectedValue(new Error('Steam library access denied'));
    await m2.startImport({ userId: 'u', steamId: 's' });
    expect(m2.getImportState().phase).toBe('empty');
  });

  it('other failures are errors, with the message', async () => {
    const m = await load();
    reply.mockRejectedValue(new Error('You just started an import. Give it a minute, then try again.'));
    await m.startImport({ userId: 'u', steamId: 's' });
    expect(m.getImportState()).toMatchObject({ phase: 'error', error: expect.stringMatching(/give it a minute/i) });
  });

  it('rows that stop arriving short of the total: late', async () => {
    const m = await load();
    counts.push(0, 100);
    reply.mockResolvedValue({ totalGames: 300, newGamesFound: 300, processing: 'background' });
    await m.startImport({ userId: 'u', steamId: 's' });
    await vi.advanceTimersByTimeAsync(20_000);
    await flush();
    expect(m.getImportState()).toMatchObject({ phase: 'late', shelved: 100 });
  });

  it('only one at a time', async () => {
    const m = await load();
    counts.push(0);
    reply.mockResolvedValue({ totalGames: 300, newGamesFound: 300, processing: 'background' });
    await m.startImport({ userId: 'u', steamId: 's' });
    await m.startImport({ userId: 'u', steamId: 's' });
    expect(reply).toHaveBeenCalledTimes(1);
  });

  it('a reload picks the count back up', async () => {
    const m = await load();
    counts.push(0);
    reply.mockResolvedValue({ totalGames: 300, newGamesFound: 300, processing: 'background' });
    await m.startImport({ userId: 'u', steamId: 's' });
    expect(JSON.parse(window.localStorage.getItem('unplayed:import:u')!)).toMatchObject({ before: 0, total: 300 });
    const fresh = await load(); // a new page
    counts.push(300);
    fresh.resumeImport('u');
    expect(fresh.getImportState()).toMatchObject({ phase: 'running', total: 300 });
    await vi.advanceTimersByTimeAsync(2000);
    await flush();
    expect(fresh.getImportState().phase).toBe('done');
    expect(reply).toHaveBeenCalledTimes(1);
  });
});
