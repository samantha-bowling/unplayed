import { useEffect, useRef, useState } from 'react';
import { INFOMERCIAL_WATCH_URL } from '@/lib/infomercial';
import { assetUrl } from '../engine/assets';
import { createCrtTube } from '../engine/crtTube';
import { paperPrimary, paperSecondary } from './buttons';

const TAPE_URL = `${import.meta.env.BASE_URL}video/infomercial.mp4`;
const WARM_UP = 0.55; // seconds for the picture to open up

/**
 * The whole infomercial, with sound, on a curved tube that fills the window: what you get for clicking the TV at the
 * back of the store. It's the store's own copy (nothing from YouTube), so its frames can be bent onto the glass.
 */
export function InfomercialPlayer({ onTrailers, onClose }: { /** Back to the TV's trailers; left out when there are none. */ onTrailers?: () => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<'playing' | 'paused' | 'ended' | 'failed'>('playing');
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    const v = video.current;
    const canvas = glass.current;
    if (!v || !canvas) return;
    playButton.current?.focus({ preventScroll: true });
    // the click that opened this is the browser's permission for sound; if it disagrees, Play is right there
    v.play().catch(() => setState((s) => (s === 'playing' ? 'paused' : s)));
    const tube = createCrtTube(canvas);
    if (!tube) {
      setFlat(true);
      return () => v.pause();
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lit = 0; // when the first frame came
    const paint = () => tube.draw(v, !lit ? 0 : still ? 1 : Math.min(1, (performance.now() - lit) / 1000 / WARM_UP));
    const perFrame = typeof HTMLVideoElement.prototype.requestVideoFrameCallback === 'function';
    // the screen's own pace while the picture opens up; after that, only when the tape has a new frame
    let raf = 0;
    const opening = () => {
      paint();
      const done = lit && (still || performance.now() - lit > WARM_UP * 1000);
      // a browser that can't say when there's a new frame keeps the screen's pace
      raf = done && perFrame ? 0 : requestAnimationFrame(opening);
    };
    let next = 0;
    const onFrame = () => {
      next = v.requestVideoFrameCallback(onFrame);
      if (!lit) lit = performance.now();
      if (!raf) paint();
    };
    if (perFrame) next = v.requestVideoFrameCallback(onFrame);
    else v.addEventListener('loadeddata', () => (lit = performance.now()), { once: true });
    raf = requestAnimationFrame(opening);
    // a paused picture still has to fit a resized window
    const resized = new ResizeObserver(() => !raf && paint());
    resized.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      if (perFrame) v.cancelVideoFrameCallback(next);
      resized.disconnect();
      tube.dispose();
      // let go of the file too, or the rest of it keeps downloading
      v.pause();
      v.removeAttribute('src');
      v.load();
    };
  }, []);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused || v.ended) v.play().catch(() => setState('paused'));
    else v.pause();
  };

  return (
    <div role="dialog" aria-label="The Unplayed infomercial" className="pointer-events-auto fixed inset-0 z-50 grid place-items-center bg-[#050506] p-2 sm:p-3">
      {/* the set: a molded shell, a deep dark bezel, then the glass */}
      <div className="flex max-h-full w-[min(100%,calc((100dvh-104px)*4/3))] flex-col rounded-[28px] border-[3px] border-black bg-gradient-to-b from-[#4a4850] via-[#34323a] to-[#201f25] p-2.5 shadow-[inset_0_2px_0_#6d6a75,inset_0_-3px_0_#121116] sm:p-3.5">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[34px/44px] bg-[#040405] shadow-[0_0_0_3px_#0a0a0c,0_0_0_5px_#55525d]">
          <canvas ref={glass} aria-hidden="true" className={`absolute inset-0 h-full w-full ${flat ? 'hidden' : ''}`} />
          <video
            ref={video}
            src={assetUrl(TAPE_URL)}
            crossOrigin="anonymous"
            playsInline
            preload="auto"
            onPlay={() => setState('playing')}
            onPause={(e) => setState(e.currentTarget.ended ? 'ended' : 'paused')}
            onEnded={() => setState('ended')}
            onError={() => setState('failed')}
            className={flat ? 'absolute inset-0 h-full w-full' : 'pointer-events-none absolute h-px w-px opacity-0'}
          />
          {state === 'failed' && <p className="absolute inset-0 m-0 grid place-items-center px-6 text-center font-vt text-3xl text-white">The tape's jammed. It's on YouTube too.</p>}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 px-1">
          <button ref={playButton} className={`min-w-[6.5rem] ${paperPrimary}`} onClick={toggle} disabled={state === 'failed'}>
            {state === 'playing' ? 'Pause' : state === 'ended' ? 'Play again' : 'Play'}
          </button>
          <button className={paperSecondary} onClick={onClose}>
            Turn it off
          </button>
          {onTrailers && (
            <button className={paperSecondary} onClick={onTrailers}>
              Flip through trailers
            </button>
          )}
          <a href={INFOMERCIAL_WATCH_URL} target="_blank" rel="noopener noreferrer" onClick={() => video.current?.pause()} className="ml-auto font-mono text-xs font-bold text-unplayed-mint hover:text-unplayed-amber">
            Watch on YouTube ▸
          </a>
        </div>
      </div>
    </div>
  );
}
