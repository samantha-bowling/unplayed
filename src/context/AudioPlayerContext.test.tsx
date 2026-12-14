import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioPlayerProvider, useClaimMusicKeys, useHushClassicMusic } from './AudioPlayerContext';

// React's act() outside a test library
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let playing = false;
let root: Root;
let host: HTMLDivElement;
let setStore: (on: boolean) => void = () => {};
let setPicker: (on: boolean) => void = () => {};

function Hush() {
  useHushClassicMusic();
  return null;
}
function Picker() {
  useClaimMusicKeys([' ']);
  return null;
}
function Page() {
  const [store, set] = useState(false);
  const [picker, setP] = useState(false);
  setStore = set;
  setPicker = setP;
  return (
    <>
      {store && <Hush />}
      {picker && <Picker />}
    </>
  );
}

const space = () => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' })));

describe('the classic music stays out of the store', () => {
  beforeEach(() => {
    playing = false;
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => {
      playing = true;
      return Promise.resolve();
    });
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
      playing = false;
    });
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => !playing);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    act(() => root.render(<AudioPlayerProvider><Page /></AudioPlayerProvider>));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('Space still plays it on the classic site', () => {
    space();
    expect(playing).toBe(true);
  });

  it('stops when the store opens, and Space no longer starts it there', () => {
    space();
    expect(playing).toBe(true);
    act(() => setStore(true));
    expect(playing).toBe(false);
    space();
    space();
    expect(playing).toBe(false);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });

  it('answers Space again after leaving the store, without starting on its own', () => {
    act(() => setStore(true));
    act(() => setStore(false));
    expect(playing).toBe(false);
    space();
    expect(playing).toBe(true);
  });

  it('does nothing outside the provider (the store previews)', () => {
    const el = document.createElement('div');
    const r = createRoot(el);
    expect(() => act(() => r.render(<Hush />))).not.toThrow();
    act(() => r.unmount());
  });

  it("leaves Space to a page that uses it (Tonight's Pick), and takes it back after", () => {
    act(() => setPicker(true));
    space();
    expect(playing).toBe(false);
    act(() => setPicker(false));
    space();
    expect(playing).toBe(true);
  });
});
