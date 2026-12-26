import { assetUrl } from './assets';

/**
 * The infomercial as the store's TV shows it: the whole tape, muted and tiny (the screen is 128 x 96), served with the
 * site so its frames can be drawn onto the TV. YouTube isn't involved until someone clicks the TV to watch it properly
 * (ui/InfomercialPlayer). It picks up where it left off each time it comes back on.
 */
const TAPE_URL = `${import.meta.env.BASE_URL}video/infomercial-tv.mp4`;

export interface Tape {
  /** The tape once it has a frame to draw, else null. */
  readonly video: HTMLVideoElement | null;
  /** It couldn't load or play here. */
  readonly failed: boolean;
  play(): void;
  pause(): void;
  dispose(): void;
}

export function createTape(): Tape {
  let v: HTMLVideoElement | null = null;
  let failed = false;
  let wanted = false;
  return {
    get video() {
      return v && v.readyState >= 2 ? v : null;
    },
    get failed() {
      return failed;
    },
    play() {
      wanted = true;
      if (!v) {
        v = document.createElement('video');
        v.muted = true;
        v.defaultMuted = true;
        v.playsInline = true;
        v.loop = true;
        v.crossOrigin = 'anonymous';
        v.addEventListener('error', () => (failed = true));
        v.src = assetUrl(TAPE_URL);
      }
      // a pause before it got going rejects too: only a refusal while it's still wanted counts
      v.play().catch(() => (failed ||= wanted));
    },
    pause() {
      wanted = false;
      v?.pause();
    },
    dispose() {
      wanted = false;
      if (!v) return;
      v.pause();
      v.removeAttribute('src');
      v.load();
      v = null;
    },
  };
}
