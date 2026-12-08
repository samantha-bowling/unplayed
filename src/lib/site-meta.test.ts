import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SHARE_IMAGE, SITE_DESCRIPTION, SITE_TITLE, SITE_URL, pageTitle, siteUrl } from './site-meta';

const root = resolve(__dirname, '../..');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const decode = (s: string) => s.replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
function tag(attr: 'name' | 'property', key: string): string | undefined {
  const m = html.match(new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`));
  return m ? decode(m[1]) : undefined;
}
/** A site path ("/x.png?v=1" or "https://unplayed.wtf/x.png") as a file under public/. */
const publicFile = (href: string) => resolve(root, 'public', href.replace(SITE_URL, '').replace(/^\//, '').replace(/\?.*$/, ''));

describe('site meta', () => {
  it('names pages after the site', () => {
    expect(pageTitle()).toBe(SITE_TITLE);
    expect(pageTitle('Leaderboard')).toBe('Leaderboard · Unplayed');
    expect(siteUrl('/u/abc')).toBe('https://unplayed.wtf/u/abc');
    expect(siteUrl('auth')).toBe('https://unplayed.wtf/auth');
  });

  it('index.html says the same thing as site-meta.ts', () => {
    expect(decode(html.match(/<title>([^<]*)<\/title>/)![1])).toBe(SITE_TITLE);
    expect(tag('name', 'description')).toBe(SITE_DESCRIPTION);
    expect(tag('property', 'og:title')).toBe(SITE_TITLE);
    expect(tag('property', 'og:description')).toBe(SITE_DESCRIPTION);
    expect(tag('name', 'twitter:title')).toBe(SITE_TITLE);
    expect(tag('name', 'twitter:description')).toBe(SITE_DESCRIPTION);
    expect(tag('property', 'og:image')).toBe(SHARE_IMAGE);
    expect(tag('name', 'twitter:image')).toBe(SHARE_IMAGE);
  });

  it('keeps the description short enough for search results', () => {
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160);
    expect(SITE_TITLE.length).toBeLessThanOrEqual(60);
  });

  it('points only at files that exist', () => {
    const hrefs = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)" href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.length).toBeGreaterThanOrEqual(4);
    const manifest = JSON.parse(readFileSync(publicFile('/site.webmanifest'), 'utf8')) as { icons: { src: string }[] };
    for (const href of [...hrefs, SHARE_IMAGE, ...manifest.icons.map((i) => i.src)]) {
      expect(existsSync(publicFile(href)), href).toBe(true);
    }
  });

  it('never points at the old builder or the old domain', () => {
    expect(html).not.toMatch(/gpt-engineer-file-uploads|lovable\.app|lovable-uploads/);
  });
});
