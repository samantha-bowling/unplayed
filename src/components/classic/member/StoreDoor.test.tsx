import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TheirStore, YourStore } from './StoreDoor';

const can = vi.hoisted(() => ({ walkIn: true, needsComputer: false }));
vi.mock('@/hooks/use-visitor-store', () => ({ canWalkIn: () => can.walkIn, storeNeedsComputer: () => can.needsComputer }));

const html = (el: JSX.Element) => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>);
const on = (walkIn: boolean, needsComputer: boolean) => Object.assign(can, { walkIn, needsComputer });

describe('the way into a store from the member page', () => {
  beforeEach(() => on(true, false));

  it('walks a visitor into their store on a computer', () => {
    const h = html(<TheirStore id="m1" name="James" />);
    expect(h).toContain('href="/u/m1/store"');
    expect(h).toContain('JAMES&#x27; STORE');
  });

  it('walks you in as a visitor from your own page seen as one', () => {
    expect(html(<TheirStore id="m1" name="James" own />)).toContain('href="/u/m1/store?as=visitor"');
  });

  it('asks a phone to use a computer, with nothing to walk into', () => {
    on(false, true);
    const h = html(<TheirStore id="m1" name="James" />);
    expect(h).toContain('on a computer');
    expect(h).not.toContain('href=');
  });

  it('shows nothing when stores are off', () => {
    on(false, false);
    expect(html(<TheirStore id="m1" name="James" />)).toBe('');
    expect(html(<YourStore id="m1" name="James" isPublic switchesId="s" />)).toBe('');
  });

  it('lets you into your own store either way, and as a visitor only while the page is public', () => {
    const open = html(<YourStore id="m1" name="James" isPublic switchesId="s" />);
    expect(open).toContain('href="/store"');
    expect(open).toContain('href="/u/m1/store?as=visitor"');
    const locked = html(<YourStore id="m1" name="James" isPublic={false} switchesId="s" />);
    expect(locked).toContain('href="/store"');
    expect(locked).toContain('DOORS LOCKED');
    expect(locked).not.toContain('as=visitor');
  });
});
