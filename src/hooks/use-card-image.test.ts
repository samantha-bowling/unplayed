import { afterEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const remove = vi.fn();
const upload = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { storage: { from: () => ({ remove, upload }) } } }));
import { useCardImage } from './use-card-image';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe({ id, isPublic }: { id: string; isPublic: boolean }) {
  useCardImage(id, { v: 1, name: 'X' }, isPublic);
  return null;
}

const roots: Root[] = [];
async function show(id: string, isPublic: boolean, root?: Root) {
  const r = root ?? createRoot(document.createElement('div'));
  if (!root) roots.push(r);
  await act(async () => r.render(React.createElement(Probe, { id, isPublic })));
  return r;
}

afterEach(() => {
  roots.splice(0).forEach((r) => act(() => r.unmount()));
  localStorage.clear();
});

describe('useCardImage: a private page takes its pictures down', () => {
  it('deletes both pictures even on a browser that never uploaded them (no note)', async () => {
    remove.mockResolvedValue({ error: null });
    await show('11111111-1111-1111-1111-111111111111', false);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove.mock.calls[0][0]).toEqual(['11111111-1111-1111-1111-111111111111.jpg', '11111111-1111-1111-1111-111111111111-store.jpg']);
  });

  it("deletes even when this browser's note says it already did (another device may have uploaded since)", async () => {
    remove.mockResolvedValue({ error: null });
    localStorage.setItem('unplayed:card-image:22222222-2222-2222-2222-222222222222', 'removed');
    await show('22222222-2222-2222-2222-222222222222', false);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it('asks once per page load, and again after the page was public in between', async () => {
    remove.mockResolvedValue({ error: null });
    const id = '33333333-3333-3333-3333-333333333333';
    const r = await show(id, false);
    await show(id, false, r);
    expect(remove).toHaveBeenCalledTimes(1);
    await show(id, true, r);
    await show(id, false, r);
    expect(remove).toHaveBeenCalledTimes(2);
  });
});
