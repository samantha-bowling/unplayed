import { describe, expect, it, vi } from 'vitest';
import { SHARE_IMAGE, SITE_DESCRIPTION as APP_DESCRIPTION, SITE_TITLE as APP_TITLE, SITE_URL } from './site-meta';
import { giftShareUrl, memberShareUrl, storeShareUrl } from './member-link';
import {
  SITE,
  SITE_DESCRIPTION,
  SITE_SHARE_IMAGE,
  SITE_TITLE,
  cardImageUrl,
  cardVersion,
  describeCard,
  handleShareRequest,
  previewHtml,
  stableStringify,
  storeImageUrl,
} from './share-card';

const ID = '7f3c2a10-0000-4000-8000-000000000042';
const card = {
  v: 1,
  name: 'fourzerofive',
  photoUrl: null,
  tagline: 'Will play it. Eventually.',
  number: '2070 4429 16',
  since: '2025',
  titles: 93,
  hours: 338,
  topGenre: 'RPG',
  grade: 'C',
  archetype: 'The Adventurer',
  archetypeDescription: 'Goes deep, across a lot of genres.',
  surprisingStat: '',
  dims: [{ label: 'Collector', score: 20 }],
  theme: 'dust_tier',
};

describe('share card: same words as the site', () => {
  it('keeps its copy of the site title, description and share image in step with site-meta', () => {
    expect(SITE).toBe(SITE_URL);
    expect(SITE_TITLE).toBe(APP_TITLE);
    expect(SITE_DESCRIPTION).toBe(APP_DESCRIPTION);
    expect(SITE_SHARE_IMAGE).toBe(SHARE_IMAGE);
  });
});

describe('card version', () => {
  it('ignores key order (the database reorders jsonb keys)', () => {
    const shuffled = Object.fromEntries(Object.entries(card).reverse());
    expect(stableStringify(shuffled)).toBe(stableStringify(card));
    expect(cardVersion(shuffled)).toBe(cardVersion(card));
  });
  it('changes when the card does', () => {
    expect(cardVersion({ ...card, grade: 'B' })).not.toBe(cardVersion(card));
    expect(cardVersion(card)).toMatch(/^[0-9a-f]{8}$/);
  });
  it('builds the image address with the version', () => {
    expect(cardImageUrl(ID.toUpperCase(), 'abcd1234')).toBe(`https://gwmygthanyycveyqqspr.supabase.co/storage/v1/object/public/cards/${ID}.jpg?v=abcd1234`);
  });
});

describe('describeCard', () => {
  it('says the numbers on the card', () => {
    expect(describeCard(card)).toEqual({
      name: 'fourzerofive',
      title: "fourzerofive's card · Unplayed",
      description: '93 games, 338 hours logged. Dust grade C. The Adventurer: goes deep, across a lot of genres.',
      alt: "fourzerofive's Unplayed membership card: The Adventurer, dust grade C",
    });
  });
  it('copes with a thin card and refuses junk', () => {
    expect(describeCard({ v: 1, name: 'x', titles: 1, hours: 1 })?.description).toBe('1 game, 1 hour logged.');
    expect(describeCard({ v: 1, name: 'x' })?.description).toBe('x is a member of Unplayed.');
    expect(describeCard(null)).toBeNull();
    expect(describeCard({ v: 2, name: 'x' })).toBeNull();
    expect(describeCard({ v: 1, name: '   ' })).toBeNull();
  });
});

describe('previewHtml', () => {
  it('escapes names and sends people on to the real page', () => {
    const html = previewHtml({ title: '<b>"hi"</b> & co', description: 'd', image: 'https://i/x.jpg?v=1&a=2', imageAlt: 'a', url: `${SITE}/u/${ID}` });
    expect(html).toContain('<title>&lt;b&gt;&quot;hi&quot;&lt;/b&gt; &amp; co</title>');
    expect(html).toContain('content="https://i/x.jpg?v=1&amp;a=2"');
    expect(html).toContain(`<meta http-equiv="refresh" content="0;url=${SITE}/u/${ID}">`);
    expect(html).toContain(`location.replace("${SITE}/u/${ID}")`);
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(html).not.toContain('<b>');
  });
});

type Reply = { status?: number; body?: unknown } | 'throw';
function deps(profile: Reply, image: Reply = { status: 200 }) {
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const r = init?.method === 'HEAD' ? image : profile;
    if (r === 'throw') throw new Error('down');
    return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status ?? 200 });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, anonKey: 'anon', spy: fetch };
}
const get = (path: string, d: ReturnType<typeof deps>) => handleShareRequest(new Request(`https://card.unplayed.wtf${path}`), d);
const tag = (html: string, prop: string) => html.match(new RegExp(`property="${prop}" content="([^"]*)"`))?.[1];

describe('handleShareRequest', () => {
  it('previews a public member with their card', async () => {
    const d = deps({ body: [{ steam_name: 'fourzerofive', profile_username: 'f', public_card: card }] });
    const res = await get(`/u/${ID}`, d);
    const html = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(tag(html, 'og:title')).toBe("fourzerofive's card · Unplayed");
    expect(tag(html, 'og:image')).toBe(cardImageUrl(ID, cardVersion(card)));
    expect(tag(html, 'og:url')).toBe(`${SITE}/u/${ID}`);
    // the anon key, and only public files
    const [url, init] = d.spy.mock.calls[0];
    expect(String(url)).toContain(`/rest/v1/v_public_profiles?id=eq.${ID}`);
    expect((init?.headers as Record<string, string>).apikey).toBe('anon');
  });
  it('uses the site picture until their browser has drawn the card', async () => {
    const html = await (await get(`/u/${ID}`, deps({ body: [{ public_card: card }] }, { status: 400 }))).text();
    expect(tag(html, 'og:title')).toBe("fourzerofive's card · Unplayed");
    expect(tag(html, 'og:image')).toBe(SITE_SHARE_IMAGE);
  });
  it('shows nothing of a private (or missing) member', async () => {
    const html = await (await get(`/u/${ID}`, deps({ body: [] }))).text();
    expect(tag(html, 'og:title')).toBe(SITE_TITLE);
    expect(tag(html, 'og:image')).toBe(SITE_SHARE_IMAGE);
    expect(html).not.toContain('fourzerofive');
  });
  it('names a public member without a card yet', async () => {
    const html = await (await get(`/u/${ID}`, deps({ body: [{ steam_name: 'newbie', public_card: null }] }))).text();
    expect(tag(html, 'og:title')).toBe('newbie · Unplayed');
    expect(tag(html, 'og:image')).toBe(SITE_SHARE_IMAGE);
  });
  it('falls back to the site card when the database is down', async () => {
    const res = await get(`/u/${ID}`, deps('throw'));
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, max-age=60');
    expect(tag(await res.text(), 'og:title')).toBe(SITE_TITLE);
  });
  it("previews a member's store link with their name on the storefront", async () => {
    const html = await (await get(`/u/${ID}/store`, deps({ body: [{ steam_name: 'fourzerofive', public_card: card }] }))).text();
    expect(tag(html, 'og:title')).toBe("Walk into fourzerofive's store · Unplayed");
    expect(tag(html, 'og:description')).toBe('93 games on the shelves. Browse them on a computer at unplayed.wtf.');
    expect(tag(html, 'og:image')).toBe(storeImageUrl(ID, cardVersion(card)));
    expect(tag(html, 'og:url')).toBe(`${SITE}/u/${ID}/store`);
  });
  it("previews a gift list link with the store picture, opening their page at the list", async () => {
    const html = await (await get(`/u/${ID}/gifts`, deps({ body: [{ steam_name: 'Rosa', public_card: card }] }))).text();
    expect(tag(html, 'og:title')).toBe(`${card.name}'s gift list · Unplayed`);
    expect(tag(html, 'og:image')).toBe(storeImageUrl(ID, cardVersion(card)));
    expect(tag(html, 'og:url')).toBe(`${SITE}/u/${ID}#gift-list`);
  });
  it('store links: the site picture until it exists, the site card when private', async () => {
    let html = await (await get(`/u/${ID}/store/`, deps({ body: [{ steam_name: 'newbie', public_card: null }] }, { status: 400 }))).text();
    expect(tag(html, 'og:title')).toBe("Walk into newbie's store · Unplayed");
    expect(tag(html, 'og:image')).toBe(SITE_SHARE_IMAGE);
    html = await (await get(`/u/${ID}/store`, deps({ body: [] }))).text();
    expect(tag(html, 'og:title')).toBe(SITE_TITLE);
    expect(tag(html, 'og:url')).toBe(`${SITE}/u/${ID}/store`);
  });
  it('sends everything else to the site', async () => {
    for (const [path, to] of [
      ['/', `${SITE}/`],
      ['/u/not-an-id', `${SITE}/u/not-an-id`],
      ['/leaderboard', `${SITE}/leaderboard`],
      [`/u/${ID}/library`, `${SITE}/u/${ID}/library`],
    ]) {
      const d = deps({ body: [] });
      const res = await get(path, d);
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe(to);
      expect(d.spy).not.toHaveBeenCalled();
    }
  });
});

describe('memberShareUrl', () => {
  it('hands out the share address only when SHARE_CARDS is on', () => {
    expect(memberShareUrl(ID, true)).toBe(`https://card.unplayed.wtf/u/${ID}`);
    expect(memberShareUrl(ID, false)).toBe(`https://unplayed.wtf/u/${ID}`);
    expect(storeShareUrl(ID, true)).toBe(`https://card.unplayed.wtf/u/${ID}/store`);
    expect(giftShareUrl(ID, true)).toBe(`https://card.unplayed.wtf/u/${ID}/gifts`);
    expect(giftShareUrl(ID, false)).toBe(`https://unplayed.wtf/u/${ID}#gift-list`);
  });
});
