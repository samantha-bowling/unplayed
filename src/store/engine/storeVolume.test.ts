import { beforeEach, describe, expect, it, vi } from 'vitest';

const fresh = async () => {
  vi.resetModules();
  return import('./storeVolume');
};

describe('store volume', () => {
  beforeEach(() => localStorage.clear());

  it('starts both sliders at the mix as made', async () => {
    const v = await fresh();
    expect(v.storeVolume('music')).toBe(v.DEFAULT_VOLUME);
    expect(v.volumeGain(v.storeVolume('ambience'))).toBe(1);
    expect(v.volumeGain(0)).toBe(0);
  });

  it('keeps the two apart and remembers them, silence included', async () => {
    const v = await fresh();
    v.setStoreVolume('music', 0);
    v.setStoreVolume('ambience', 90);
    const again = await fresh();
    expect(again.storeVolume('music')).toBe(0);
    expect(again.storeVolume('ambience')).toBe(90);
  });

  it('shrugs off a bad saved value, and tells listeners until they stop', async () => {
    localStorage.setItem('unplayed-store-music-volume', 'loud');
    const v = await fresh();
    expect(v.storeVolume('music')).toBe(v.DEFAULT_VOLUME);
    const heard = vi.fn();
    const stop = v.onStoreVolume(heard);
    v.setStoreVolume('music', 250);
    stop();
    v.setStoreVolume('music', 10);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
