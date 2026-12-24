import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The real Supabase client, with only the network faked: a stand-in client would hide how it has to be called.
describe('the library from the database', () => {
  const asked: string[] = [];
  let answer: unknown[] = [];
  beforeEach(() => {
    asked.length = 0;
    vi.resetModules();
    vi.stubGlobal('fetch', async (u: string | URL | Request) => {
      asked.push(new URL(u instanceof Request ? u.url : String(u)).pathname);
      return new Response(JSON.stringify(answer), { status: 200, headers: { 'content-type': 'application/json' } });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('puts the real catalog on the shelves', async () => {
    answer = [{ section: 'Action', letter: 'A', books: 3, first_pos: 0 }];
    const { loadLibrary } = await import('./library');
    const { plan } = await loadLibrary();
    expect(asked).toEqual(['/rest/v1/rpc/get_library_shelves']);
    expect(plan).toMatchObject({ sample: false, total: 3 });
  });

  it("reads everyone's numbers for the rooms", async () => {
    answer = [{ id: 440, pos: 1, section: 'Action', members: 50, most: 'opened' }];
    const { libraryCounts } = await import('./libraryCounts');
    const counts = await libraryCounts([440]);
    expect(asked).toEqual(['/rest/v1/rpc/get_library_counts']);
    expect(counts.get(440)).toMatchObject({ members: 50, most: 'opened' });
  });

  it('asks again when the first try fails', async () => {
    const good = globalThis.fetch;
    let tries = 0;
    vi.stubGlobal('fetch', async (u: string | URL | Request) => (++tries === 1 ? new Response('{"message":"down"}', { status: 500 }) : good(u)));
    answer = [{ section: 'Action', letter: 'A', books: 3, first_pos: 0 }];
    const { loadLibrary } = await import('./library');
    expect((await loadLibrary()).plan).toMatchObject({ sample: false, total: 3 });
    expect(tries).toBe(2);
  });

  it('asks once and keeps a real answer, but never a made-up one', async () => {
    const { openLibrary } = await import('./library');
    answer = [];
    expect((await openLibrary()).plan.sample).toBe(true);
    answer = [{ section: 'Action', letter: 'A', books: 3, first_pos: 0 }];
    expect((await openLibrary()).plan.sample).toBe(false);
    expect((await openLibrary()).plan.total).toBe(3);
    expect(asked).toHaveLength(2);
  });

  it('falls back to the sample shelves when the database has none', async () => {
    answer = [];
    const { loadLibrary } = await import('./library');
    expect((await loadLibrary()).plan.sample).toBe(true);
  });
});
