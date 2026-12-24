import { renderToString } from 'react-dom/server';
import { HelmetProvider, type HelmetServerState } from 'react-helmet-async';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import PageMeta from './PageMeta';

const canUseDOM = HelmetProvider as unknown as { canUseDOM: boolean };

function tags(el: JSX.Element): string {
  const was = canUseDOM.canUseDOM;
  canUseDOM.canUseDOM = false;
  try {
    const context: { helmet?: HelmetServerState } = {};
    renderToString(<HelmetProvider context={context}>{el}</HelmetProvider>);
    return context.helmet!.meta.toString() + context.helmet!.link.toString();
  } finally {
    canUseDOM.canUseDOM = was;
  }
}

describe('PageMeta', () => {
  it('gives a public page its canonical address and leaves it open to search', () => {
    const t = tags(<PageMeta title="About" path="/about" />);
    expect(t).toMatch(/rel="canonical" href="https:\/\/unplayed\.wtf\/about"/);
    expect(t).not.toContain('noindex');
  });

  it("keeps a member's page out of search but still names it in link previews", () => {
    const t = tags(<PageMeta title="Lantern Keeper" path="/u/abc" noindex />);
    expect(t).toMatch(/name="robots" content="noindex"/);
    expect(t).toMatch(/property="og:url" content="https:\/\/unplayed\.wtf\/u\/abc"/);
    expect(t).not.toContain('canonical');
  });

  it("marks every tag on members' pages and stores noindex, where crawlers can read it", () => {
    const root = resolve(__dirname, '../..');
    for (const f of ['src/pages/ProfilePage.tsx', 'src/pages/VisitStorePage.tsx', 'src/components/classic/member/ClassicVisitor.tsx']) {
      const metas = readFileSync(resolve(root, f), 'utf8').match(/<PageMeta .*$/gm) ?? [];
      expect(metas.length, f).toBeGreaterThan(0);
      for (const m of metas) expect(m, f).toMatch(/ noindex( \/)?>/);
    }
    expect(readFileSync(resolve(root, 'public/robots.txt'), 'utf8')).not.toMatch(/^Disallow: \/(u|profile)?\/?$/m);
  });
});
