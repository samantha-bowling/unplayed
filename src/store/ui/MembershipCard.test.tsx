import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildInventory } from '../data/inventory';
import { buildMembership } from '../lib/membership';
import { MembershipCard } from './MembershipCard';

vi.mock('./cardArt', () => ({ drawCard: vi.fn(), W: 640, H: 404, SIGNATURE_FONT: 'cursive' }));

const card = (publicProfile: boolean) => buildMembership(buildInventory([]), { id: 'user-1', name: 'dustmagnet', publicProfile });
const STORE = 'https://card.unplayed.wtf/u/user-1/store';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('MembershipCard links', () => {
  const writeText = vi.fn();
  let root: Root;
  let el: HTMLDivElement;
  const show = (props: Omit<ComponentProps<typeof MembershipCard>, 'onClose'>) => act(() => root.render(<MembershipCard {...props} onClose={() => undefined} />));
  const button = (label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent === label);
  const click = (label: string) => act(async () => button(label)!.click());

  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ setTransform: () => undefined } as never);
    el = document.createElement('div');
    root = createRoot(el);
  });
  afterEach(() => act(() => root.unmount()));

  it('copies the store link and tells SAM', async () => {
    const onStoreCopied = vi.fn();
    show({ membership: card(true), storeUrl: STORE, onStoreCopied });
    await click('Copy store link');
    expect(writeText).toHaveBeenCalledWith(STORE);
    expect(onStoreCopied).toHaveBeenCalledOnce();
    expect(button('Copied')).toBeTruthy();
    expect(button('Copy page link')).toBeTruthy();
  });

  it('copies the page link without SAM', async () => {
    const onStoreCopied = vi.fn();
    const m = card(true);
    show({ membership: m, storeUrl: STORE, onStoreCopied });
    await click('Copy page link');
    expect(writeText).toHaveBeenCalledWith(m.profileUrl);
    expect(onStoreCopied).not.toHaveBeenCalled();
  });

  it('offers no store link without one (a private page, or a visit)', () => {
    show({ membership: card(false) });
    expect(button('Copy store link')).toBeUndefined();
  });
});
