/**
 * Unplayed TV: everything public on our YouTube channel, newest first, Shorts included. It plays YouTube's own "uploads"
 * list for the channel, so a new video is on as soon as YouTube makes it public, and scheduled or unlisted ones never
 * are. It's YouTube's player (no-cookie), and nothing contacts YouTube until someone turns the channel on, which is
 * what the Privacy Policy says; keep the two in step. YouTube's rules: nothing drawn over the player, no part covered.
 */
export const CHANNEL_URL = 'https://www.youtube.com/@unplayedwtf';
/** The channel's id with UC swapped for UU: the list of its uploads. */
const UPLOADS = 'UUMGWSOBMAeuh0YnW532EGpA';
const API_URL = 'https://www.youtube.com/iframe_api';
const HOLD_ON_MS = 12_000;

/** The parts of YouTube's IFrame Player API used here: https://developers.google.com/youtube/iframe_api_reference */
interface YtPlayer {
  playVideo(): void;
  mute(): void;
  nextVideo(): void;
  previousVideo(): void;
  getPlaylist(): string[] | null;
  getPlaylistIndex(): number;
  destroy(): void;
}
interface YtApi {
  Player: new (
    frame: HTMLIFrameElement,
    options: { events: { onReady?: () => void; onStateChange?: (e: { data: number }) => void; onError?: () => void } },
  ) => YtPlayer;
}
declare global {
  interface Window {
    YT?: YtApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let api: Promise<YtApi> | null = null;
function loadApi(): Promise<YtApi> {
  api ??= new Promise<YtApi>((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(late);
      script.remove();
      api = null; // the next try starts over
      reject(new Error("YouTube didn't answer"));
    };
    const late = setTimeout(fail, HOLD_ON_MS);
    window.onYouTubeIframeAPIReady = () => {
      clearTimeout(late);
      resolve(window.YT!);
    };
    script.src = API_URL;
    script.async = true;
    script.onerror = fail;
    document.head.append(script);
  });
  return api;
}

export interface Channel {
  /** Next (1) or previous (-1) video, around the ends. */
  flip(dir: 1 | -1): void;
  dispose(): void;
}

/** Put the channel on inside `host`, from the newest video. Call it from a click, or the browser may hold the sound. */
export function turnOnChannel(
  host: HTMLElement,
  { muted = false, onVideo, onFail }: { muted?: boolean; /** Which one is on, from 1, of how many. */ onVideo: (n: number, of: number) => void; onFail: () => void },
): Channel {
  const frame = document.createElement('iframe');
  frame.src = `https://www.youtube-nocookie.com/embed/videoseries?${new URLSearchParams({
    listType: 'playlist',
    list: UPLOADS,
    enablejsapi: '1',
    origin: window.location.origin,
    loop: '1',
    playsinline: '1',
    rel: '0',
  })}`;
  frame.title = 'Unplayed TV, from YouTube';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin'; // YouTube won't play without knowing the site
  frame.className = 'absolute inset-0 h-full w-full border-0';
  host.replaceChildren(frame);

  let gone = false;
  let player: YtPlayer | null = null;
  let ready = false;
  let dir: 1 | -1 = 1;
  let duds = 0; // videos in a row that wouldn't play here
  const flip = (d: 1 | -1) => {
    dir = d;
    if (!ready || !player) return;
    if (d === 1) player.nextVideo();
    else player.previousVideo();
  };
  loadApi().then(
    (yt) => {
      if (gone) return;
      const p = new yt.Player(frame, {
        events: {
          onReady: () => {
            if (gone) return;
            ready = true;
            if (muted) p.mute();
            p.playVideo();
          },
          onStateChange: ({ data }) => {
            if (gone) return;
            if (data === 1) {
              duds = 0;
              dir = 1;
            }
            const list = p.getPlaylist();
            if (list?.length) onVideo(p.getPlaylistIndex() + 1, list.length);
          },
          // one that's been pulled: carry on the way they were going
          onError: () => {
            if (gone) return;
            if (++duds > 4) onFail();
            else flip(dir);
          },
        },
      });
      player = p;
    },
    () => !gone && onFail(),
  );
  return {
    flip,
    dispose() {
      if (gone) return;
      gone = true;
      player?.destroy();
      host.replaceChildren();
    },
  };
}
