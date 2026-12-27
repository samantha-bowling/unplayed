import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { turnOnChannel } from './unplayed-tv';

type Events = { onReady: () => void; onStateChange: (e: { data: number }) => void; onError: () => void };
let events: Events;
const player = {
  playVideo: vi.fn(),
  mute: vi.fn(),
  nextVideo: vi.fn(),
  previousVideo: vi.fn(),
  getPlaylist: () => ['a', 'b', 'c'],
  getPlaylistIndex: () => 1,
  destroy: vi.fn(),
};

const settle = () => new Promise((r) => setTimeout(r));

describe('Unplayed TV', () => {
  beforeEach(() => {
    window.YT = {
      Player: function (_: HTMLIFrameElement, o: { events: Events }) {
        events = o.events;
        return player;
      },
    } as unknown as typeof window.YT;
  });
  afterEach(() => vi.clearAllMocks());

  it("plays the channel's uploads in the no-cookie player, and says which one is on", async () => {
    const host = document.createElement('div');
    const onVideo = vi.fn();
    const tv = turnOnChannel(host, { onVideo, onFail: vi.fn() });
    const src = new URL(host.querySelector('iframe')!.src);
    expect(src.host).toBe('www.youtube-nocookie.com');
    expect(src.searchParams.get('list')).toBe('UUMGWSOBMAeuh0YnW532EGpA');
    await settle();
    tv.flip(1); // too soon: the player isn't ready
    expect(player.nextVideo).not.toHaveBeenCalled();
    events.onReady();
    expect(player.playVideo).toHaveBeenCalled();
    expect(player.mute).not.toHaveBeenCalled();
    events.onStateChange({ data: 1 });
    expect(onVideo).toHaveBeenCalledWith(2, 3);
    tv.flip(-1);
    expect(player.previousVideo).toHaveBeenCalledTimes(1);
    tv.dispose();
    tv.dispose();
    expect(player.destroy).toHaveBeenCalledTimes(1);
    expect(host.childElementCount).toBe(0);
  });

  it('starts quiet when the store is muted, and passes over videos that are gone until too many are', async () => {
    const onFail = vi.fn();
    const tv = turnOnChannel(document.createElement('div'), { muted: true, onVideo: vi.fn(), onFail });
    await settle();
    events.onReady();
    expect(player.mute).toHaveBeenCalled();
    for (let i = 0; i < 4; i++) events.onError();
    expect(player.nextVideo).toHaveBeenCalledTimes(4);
    expect(onFail).not.toHaveBeenCalled();
    events.onError();
    expect(onFail).toHaveBeenCalledTimes(1);
    tv.dispose();
  });
});
