import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import StorefrontHero from './StorefrontHero';

const html = readFileSync(resolve(__dirname, '../../../../index.html'), 'utf8');
const source = new DOMParser().parseFromString(html, 'text/html');
const shell = () => (source.getElementById('front-shell') as HTMLTemplateElement).content;

const words = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim();
const looks = (el: Element | null) => (el?.getAttribute('class') ?? '').split(/\s+/).sort().join(' ');

/** index.html's copy of the hero is swapped for the real one when the app starts: any difference is a visible jump. */
describe("index.html's copy of the front page hero", () => {
  const real = document.createElement('div');
  real.innerHTML = renderToStaticMarkup(
    <MemoryRouter>
      <StorefrontHero />
    </MemoryRouter>,
  );
  const both = (selector: string) => [shell().querySelector(`section ${selector}`), real.querySelector(`section ${selector}`)] as const;

  it('says the same words in the same type', () => {
    for (const selector of ['h1', 'h1 + p', '.classic-btn', 'h1 ~ p:last-of-type']) {
      const [copy, hero] = both(selector);
      expect(copy, selector).not.toBeNull();
      expect(looks(copy), selector).toBe(looks(hero));
    }
    for (const selector of ['h1', 'h1 + p', '.classic-btn']) {
      const [copy, hero] = both(selector);
      expect(words(copy), selector).toBe(words(hero));
    }
  });

  it('puts the still in the same place', () => {
    const [copy, hero] = both('img');
    expect(looks(copy)).toBe(looks(hero));
    expect(shell().querySelector('source')!.getAttribute('media')).toBe('(max-width: 767px)'); // usePhone's
  });
});

describe('when index.html shows its copy', () => {
  const decide = [...source.querySelectorAll('script')].find((s) => s.textContent!.includes('importNode'))!.textContent!;
  const run = (href: string) => {
    const at = new URL(href);
    const page = document.implementation.createHTMLDocument();
    page.body.appendChild(page.importNode(source.getElementById('front-shell')!, true));
    const win: { __frontShell?: DocumentFragment } = {};
    const matchMedia = () => ({ matches: false });
    new Function('window', 'document', 'location', 'matchMedia', 'innerWidth', decide)(win, page, at, matchMedia, 1366);
    return !!win.__frontShell;
  };
  afterEach(() => {
    localStorage.clear();
  });

  it('only on "/", for a browser nobody is signed in on', () => {
    expect(run('https://unplayed.wtf/')).toBe(true);
    expect(run('https://unplayed.wtf/about')).toBe(false);
    expect(run('https://unplayed.wtf/?code=abc')).toBe(false);
    expect(run('https://preview--unplayed.lovable.app/')).toBe(false);
    localStorage.setItem('sb-gwmygthanyycveyqqspr-auth-token', '{}');
    expect(run('https://unplayed.wtf/')).toBe(false);
  });
});
