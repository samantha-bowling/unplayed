import { supabase } from '@/integrations/supabase/client';

/**
 * Steam trailers for the store's TV: muted on the cart, with sound on the big one (ui/TrailerPlayer). The list comes from the steam-trailers edge function
 * (Steam's store API sends no CORS headers); the video itself streams straight from Steam's CDN,
 * which does, so its frames can be drawn onto the TV's canvas. Steam serves HLS only now: Safari
 * plays it natively, everyone else gets hls.js, loaded the first time a trailer plays.
 */

export interface Trailer {
  name: string;
  hls: string;
  thumbnail: string | null;
}

// null: we couldn't ask (offline, a blip); not kept, so the next ask tries again
const lists = new Map<number, Promise<Trailer[] | null>>();

function lookUp(appId: number): Promise<Trailer[] | null> {
  let p = lists.get(appId);
  if (!p) {
    p = supabase.functions
      .invoke('steam-trailers', { body: { appId } })
      // steam-trailers answers 200 with an error when Steam is rate-limiting: that's "couldn't ask", not "none"
      .then(({ data, error }) => (error || data?.error ? null : Array.isArray(data?.trailers) ? (data.trailers as Trailer[]) : []))
      .catch(() => null)
      .then((list) => {
        if (list === null) lists.delete(appId);
        return list;
      });
    lists.set(appId, p);
  }
  return p;
}

/** A game's trailers (Steam's highlighted one first); [] when it has none or we can't reach them. */
export function trailersFor(appId: number): Promise<Trailer[]> {
  return lookUp(appId).then((list) => list ?? []);
}

/** How many trailers a game has: 0 when Steam has none, null when we couldn't find out. */
export function trailerCount(appId: number): Promise<number | null> {
  return lookUp(appId).then((list) => (list === null ? null : list.length));
}

// the light build: no alternate audio, subtitles or DRM, none of which a trailer needs
type HlsInstance = import('hls.js/light').default;

export interface TrailerPlayer {
  /** The playing video, to draw from; null between trailers. */
  readonly video: HTMLVideoElement | null;
  /** Start a trailer. Resolves true once frames are coming, false if it couldn't play. */
  play(url: string): Promise<boolean>;
  stop(): void;
  dispose(): void;
}

/**
 * `on`: play on this video element, with its sound as it's set, instead of a hidden muted one. `lines`: the smallest
 * picture that will do.
 */
export function createTrailerPlayer({ on, lines = 360 }: { on?: HTMLVideoElement; lines?: number } = {}): TrailerPlayer {
  let video: HTMLVideoElement | null = null;
  let hls: HlsInstance | null = null;
  let token = 0;
  const stop = () => {
    token++;
    hls?.destroy();
    hls = null;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    video = null;
  };
  return {
    get video() {
      return video;
    },
    async play(url) {
      stop();
      const mine = ++token;
      const v = on ?? document.createElement('video');
      if (!on) {
        v.muted = true;
        v.defaultMuted = true;
      }
      v.playsInline = true;
      v.crossOrigin = 'anonymous';
      v.preload = 'auto';
      const ready = new Promise<boolean>((resolve) => {
        const done = (ok: boolean) => {
          clearTimeout(timer);
          resolve(ok);
        };
        const timer = window.setTimeout(() => done(false), 10000);
        v.addEventListener('playing', () => done(true), { once: true });
        v.addEventListener('error', () => done(false), { once: true });
      });
      if (v.canPlayType('application/vnd.apple.mpegurl')) {
        v.src = url;
      } else {
        const { default: Hls } = await import('hls.js/light');
        if (mine !== token || !Hls.isSupported()) return false;
        // a CRT doesn't need 1080p: the smallest rendition at or above `lines`
        const h = new Hls({ maxBufferLength: 12, backBufferLength: 0, startLevel: 0, capLevelToPlayerSize: false });
        h.on(Hls.Events.MANIFEST_PARSED, (_e, d) => {
          const levels = d.levels.map((l, i) => ({ i, h: l.height || 0 })).sort((a, b) => a.h - b.h);
          const pick = levels.find((l) => l.h >= lines) ?? levels[levels.length - 1];
          if (pick) h.currentLevel = pick.i;
        });
        h.on(Hls.Events.ERROR, (_e, d) => {
          if (d.fatal && mine === token) v.dispatchEvent(new Event('error'));
        });
        h.loadSource(url);
        h.attachMedia(v);
        hls = h;
      }
      video = v;
      v.play().catch((e) => {
        if (mine !== token) return; // stopped or flipped past: not this trailer's problem
        // no sound without a click, says the browser: play it muted, and the TV offers to turn the sound on
        if (e?.name === 'NotAllowedError' && !v.muted) {
          v.muted = true;
          v.play().catch(() => mine === token && v.dispatchEvent(new Event('error')));
        } else v.dispatchEvent(new Event('error'));
      });
      const ok = await ready;
      if (mine !== token) return false;
      if (!ok) stop();
      return ok;
    },
    stop,
    dispose: stop,
  };
}
