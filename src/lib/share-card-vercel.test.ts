import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../../share/api/card';

const ID = '7f3c2a10-0000-4000-8000-000000000042';

afterEach(() => vi.unstubAllGlobals());

describe('share address on Vercel (share/api/card.ts)', () => {
  it('reads the original path from ?path= (vercel.json rewrites everything here)', async () => {
    const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetch);
    const res = await handler(new Request(`https://card.unplayed.wtf/api/card?path=/u/${ID}`));
    expect(res.status).toBe(200);
    expect(String(fetch.mock.calls[0][0])).toContain(`v_public_profiles?id=eq.${ID}`);
    expect(await res.text()).toContain(`<meta http-equiv="refresh" content="0;url=https://unplayed.wtf/u/${ID}">`);
  });
  it('answers robots.txt itself and sends other paths to the site', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const robots = await handler(new Request('https://card.unplayed.wtf/api/card?path=/robots.txt'));
    expect(await robots.text()).toContain('Allow: /');
    const other = await handler(new Request('https://card.unplayed.wtf/api/card?path=/leaderboard'));
    expect(other.status).toBe(302);
    expect(other.headers.get('location')).toBe('https://unplayed.wtf/leaderboard');
  });
});
